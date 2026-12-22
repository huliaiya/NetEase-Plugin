import dashenLogin from '../utils/dashenLogin.js'
import Config from '#components/Config.js'
import { PluginData } from '#components'
import authStore from '../utils/authStore.js'
import { SIGNER_GROUP_HINT, signerBase } from '../utils/appSigner.js'
import { signerSession } from '../utils/appApi.js'
import fs from 'node:fs'
import path from 'node:path'

// 进行中的扫码会话与轮询定时器，锚 globalThis 防热重载丢失
const sessions = (globalThis.__gokLoginSessions ||= new Map())
const timers = (globalThis.__gokLoginTimers ||= new Map())
const QR_TTL = 3 * 60 * 1000
const POLL_MS = 3000
const QR_FILE = path.join(PluginData, 'login_qr.png')

function clearSession (qq) {
  clearInterval(timers.get(qq))
  timers.delete(qq)
  sessions.delete(qq)
}

/** 多通道通知：优先旧事件回复，失败则主动私聊（官方机器人会话过期时兜底） */
async function notify (qq, e, text) {
  try {
    if (e?.reply) { await e.reply(text); return true }
  } catch (err) {
    globalThis.logger?.warn?.(`[网易登录] 事件回复失败，改私聊：${err?.message || err}`)
  }
  try {
    if (typeof Bot !== 'undefined' && Bot.pickFriend) {
      const friend = Bot.pickFriend(qq)
      if (friend) { await friend.sendMsg(text); return true }
    }
  } catch (err) {
    globalThis.logger?.warn?.(`[网易登录] pickFriend 私聊失败：${err?.message || err}`)
  }
  // 最后兜底：用当前 bot 主动发私聊（多账号框架下指定 self_id）
  try {
    if (typeof Bot !== 'undefined' && Bot.sendFriendMsg) {
      await Bot.sendFriendMsg(e?.self_id || '', qq, text)
      return true
    }
  } catch (err) {
    globalThis.logger?.warn?.(`[网易登录] sendFriendMsg 失败：${err?.message || err}`)
  }
  globalThis.logger?.error?.(`[网易登录] 通知发送失败：${text}`)
  return false
}

export class NetEaseLogin extends plugin {
  constructor () {
    super({
      name: '网易_扫码登录',
      dsc: '网易大神扫码登录',
      event: 'message',
      priority: 90,
      rule: [
        { reg: '^#网易全局登录$', fnc: 'startGlobal', permission: 'master' },
        { reg: '^#网易登录$', fnc: 'start' },
        { reg: '^#网易登录状态$', fnc: 'status' },
        { reg: '^#网易(退出|登出|注销)(登录)?$', fnc: 'logout' }
      ]
    })
  }

  start (e) { return this.beginLogin(e, false) }
  startGlobal (e) { return this.beginLogin(e, true) }

  async beginLogin (e, global) {
    const qq = String(e.user_id)
    try {
      const { uuid, qrUrl } = await dashenLogin.createQrcode()
      clearSession(qq)
      sessions.set(qq, { uuid, startedAt: Date.now(), e, global })

      // 二维码存文件，用 segment.image 发送（比直接发 Buffer 兼容）
      const img = await dashenLogin.qrcodeImage(uuid)
      fs.mkdirSync(PluginData, { recursive: true })
      fs.writeFileSync(QR_FILE, img)
      await this.reply((global
        ? '全局扫码登录：用大神 App 扫下面的二维码并点确认。\n登录后插件全局凭据改用这个账号，其他人 #网易登录 仍只作为各自账号凭据。\n'
        : '扫码登录：用大神 App 扫下面的二维码并点确认。\n我会自动检测登录，不用再发指令。\n') + SIGNER_GROUP_HINT)
      // 先发图片；只有真发不出去才发链接兜底
      let imageSent = false
      try {
        if (typeof segment !== 'undefined') {
          await e.reply(segment.image(QR_FILE))
        } else {
          await e.reply(`[CQ:image,file=${QR_FILE}]`)
        }
        imageSent = true
      } catch (imgErr) {
        globalThis.logger?.warn?.(`[网易扫码] 二维码图片发送失败，改发链接：${imgErr?.message || imgErr}`)
      }
      if (!imageSent) await this.reply(`二维码图片发送失败，打开这个链接扫码：${qrUrl}`)

      // 自动轮询，不再需要手动确认
      this.startPolling(qq, e)
    } catch (err) {
      clearSession(qq)
      return this.reply(`生成二维码失败：${err.message}`)
    }
  }

  startPolling (qq, e) {
    clearInterval(timers.get(qq))
    const timer = setInterval(async () => {
      const s = sessions.get(qq)
      if (!s || Date.now() - s.startedAt > QR_TTL) {
        clearSession(qq)
        await notify(qq, e, '二维码已过期，重新发 #网易登录。')
        return
      }
      try {
        const state = await dashenLogin.poll(s.uuid)
        globalThis.logger?.debug?.(`[网易登录] 轮询 qq=${qq} state=${JSON.stringify(state)}`)
        if (state === 'waiting') return
        if (state === 'scanned') {
          if (!s.notified) { s.notified = true; await notify(qq, e, '已检测到扫码，请在 App 里点「确认登录」…') }
          // 用户可能已点确认但 status 滞后，试着完成登录（finish 内会二次校验）
          const ok = await this.finishLogin(qq, e, s.uuid, s.global)
          if (ok) { clearInterval(timer); timers.delete(qq) }
          return
        }
        if (state !== 'confirmed') return
        // 扫码确认，尝试完成登录；成功后 finishLogin 内部会清定时器
        const ok = await this.finishLogin(qq, e, s.uuid, s.global)
        if (ok) { clearInterval(timer); timers.delete(qq) }
      } catch (err) {
        if (err?.code === 409) return // 待确认，继续轮询
        globalThis.logger?.warn?.(`[网易扫码] 轮询失败：${err?.message || err}`)
      }
    }, POLL_MS)
    timers.set(qq, timer)
  }

  async finishLogin (qq, e, uuid, global = false) {
    try {
      const cred = await dashenLogin.finish(uuid)
      sessions.delete(qq)

      // 登录凭据按用户隔离保存（各人用各人的 token）
      authStore.setCreds(qq, {
        reportToken: cred.reportToken,
        dts: cred.dts,
        glUid: cred.glUid,
        cookie: cred.cookie,
        loginAt: Date.now(),
        expiresAt: cred.cookieExpiresAt || 0
      })

      // 全局登录：把凭据写进插件全局配置，作为插件默认登录凭证
      if (global) {
        const fields = {
          reportToken: cred.reportToken,
          dts: cred.dts,
          glToken: cred.glToken,
          glUid: cred.glUid,
          cookie: cred.cookie,
          loginAt: Date.now(),
          expiresAt: cred.cookieExpiresAt || 0
        }
        for (const [k, v] of Object.entries(fields)) Config.modify('config', `dashen.${k}`, v)
        globalThis.logger?.info?.(`[网易全局登录] qq=${qq} 已更新全局凭据 uid=${cred.glUid}`)
      }
      // 自动绑定账号下所有游戏角色（批量一次写盘）
      const bound = (cred.roles || []).length
      if (bound) {
        authStore.addBindings(qq, cred.roles.map(role => ({
          roleId: role.roleId,
          uid: '',
          nickname: role.nick || role.game,
          avatar: '',
          game: role.game,
          appKey: role.appKey,
          server: role.server,
          serverName: role.serverName,
          reportToken: role.reportToken || '',
          dts: role.dts || ''
        })))
      }

      const roleLines = (cred.roles || []).map(r => `· ${r.game} ${r.nick || r.roleId}`).join('\n')
      const successMsg = global
        ? `全局登录成功！已更新插件全局凭据，并绑定 ${bound} 个游戏角色：\n${roleLines || '（没拉到角色，可手动 #绑定网易 <角色ID>）'}\n其他人发 #网易登录 仍只作为各自账号凭据。`
        : `扫码登录成功！已自动绑定 ${bound} 个游戏角色：\n${roleLines || '（没拉到角色，可手动 #绑定网易 <角色ID>）'}\n发 #网易帮助 查看帮助。`
      globalThis.logger?.info?.(`[网易登录] qq=${qq} ${global ? '全局' : ''}登录成功，绑定 ${bound} 个角色`)
      // 先存待补推：官方机器人异步回复常超时，发不出时下次发指令再补推
      authStore.setPendingNotice(qq, successMsg)
      await notify(qq, e, successMsg)
      // pending 保留到用户下次发消息时补推，避免官方机器人静默失败误判为成功
      return true
    } catch (err) {
      if (err?.code === 409) return false // 还没真正确认，交给轮询继续等
      globalThis.logger?.error?.(`[网易登录] qq=${qq} 登录失败：${err?.stack || err?.message || err}`)
      await notify(qq, e, `登录完成失败：${err.message}`)
      return false
    }
  }


  logout () {
    const qq = String(this.e.user_id)
    clearSession(qq)
    const creds = authStore.getCreds(qq)
    const count = authStore.listBindings(qq).length
    authStore.clearUser(qq)
    if (!creds && !count) return this.reply('你现在没有登录网易大神，无需退出。')
    return this.reply(`已退出网易大神登录：已清除本账号的登录凭据${count ? `及 ${count} 个绑定角色` : ''}。\n之后查询需要重新 #网易登录 扫码。`)
  }
  async status () {
    const qq = String(this.e.user_id)
    const pending = authStore.takePendingNotice(qq)
    if (pending) return this.reply(pending)
    const creds = authStore.getCreds(qq)
    const c = Config.get('config', 'dashen', {}) || {}
    const logged = Boolean(creds?.reportToken || (c.reportToken && c.dts))
    const list = authStore.listBindings(qq)
    const games = [...new Set(list.map(b => b.game).filter(Boolean))].join('、')
    const dayMs = 24 * 60 * 60 * 1000
    const fmt = (ts, withTime) => new Intl.DateTimeFormat('zh-CN', withTime
      ? { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'short' }
      : { timeZone: 'Asia/Shanghai' }).format(new Date(ts))

    let loginText = ''
    if (creds?.loginAt) {
      const days = Math.max(0, Math.floor((Date.now() - creds.loginAt) / dayMs))
      loginText = `${fmt(creds.loginAt)}（已登录 ${days} 天）`
    }
    let expireText = logged ? '未知（重新 #网易登录 扫码后可读取 cookie 过期时间）' : '—'
    let expired = false
    if (creds?.expiresAt) {
      const remain = Math.ceil((creds.expiresAt - Date.now()) / dayMs)
      if (remain > 0) expireText = `还剩约 ${remain} 天（${fmt(creds.expiresAt, true)} 过期）`
      else { expireText = `已过期（${fmt(creds.expiresAt, true)}），请重新 #网易登录`; expired = true }
    }
    const roles = list.map((b, i) => ({ name: b.nickname || b.roleId, game: b.game || '', current: authStore.currentIndexOf(qq, authStore.bindingGameKey(b)) === i }))

    let signerText = '未配置签名服务地址'
    if (signerBase()) {
      const sess = await signerSession()
      if (!sess) signerText = '不可用（连接失败）'
      else if (sess.hasUrsToken) signerText = '已连接 · 有登录会话'
      else signerText = '已连接 · 无登录会话'
    }

    if (this.e?.runtime?.render) {
      try {
        await this.e.runtime.render('NetEase-Plugin', 'login/status', { logged, loginText, expireText, expired, roleCount: list.length, games, roles, signerText, imgType: 'png' })
        return true
      } catch (err) {
        globalThis.logger?.warn?.(`[网易登录状态] 渲染失败，回退文字：${err?.message || err}`)
      }
    }
    const lines = [`登录状态：${logged ? '已登录' : '未登录'}`]
    if (loginText) lines.push(`登录时间：${loginText}`)
    lines.push(`过期天数：${expireText}`)
    lines.push(`签名服务会话：${signerText}`)
    lines.push(`已绑定角色：${list.length} 个${games ? `（${games}）` : ''}`)
    return this.reply(lines.join('\n'))
  }
}
