import dashenLogin from '../utils/dashenLogin.js'
import Config from '#components/Config.js'

// 进行中的扫码会话：QQ → { uuid, startedAt }。锚 globalThis 防热重载丢失。
const sessions = (globalThis.__gokLoginSessions ||= new Map())
const QR_TTL = 3 * 60 * 1000

export class NetEaseLogin extends plugin {
  constructor () {
    super({
      name: '网易_扫码登录',
      dsc: '网易大神扫码登录',
      event: 'message',
      priority: 90,
      rule: [
        { reg: '^#网易扫码$', fnc: 'start' },
        { reg: '^#网易扫码确认$', fnc: 'confirm' },
        { reg: '^#网易登录状态$', fnc: 'status' }
      ]
    })
  }

  async start (e) {
    try {
      const { uuid, qrUrl } = await dashenLogin.createQrcode()
      sessions.set(String(e.user_id), { uuid, startedAt: Date.now() })
      const img = await dashenLogin.qrcodeImage(uuid)
      await this.reply(`扫码登录：用大神 App 扫下面的二维码并确认。\n二维码 3 分钟有效，扫完发 #网易扫码确认。\n（图没出来就打开：${qrUrl}）`)
      await this.reply([img])
    } catch (err) {
      return this.reply(`生成二维码失败：${err.message}`)
    }
  }

  async confirm (e) {
    const s = sessions.get(String(e.user_id))
    if (!s || Date.now() - s.startedAt > QR_TTL) {
      sessions.delete(String(e.user_id))
      return this.reply('没有有效的扫码会话，先发 #网易扫码 获取二维码。')
    }
    try {
      const state = await dashenLogin.poll(s.uuid)
      if (state === 'waiting') return this.reply('还没检测到扫码，确认手机已扫码并点了"确认登录"，稍后再发 #网易扫码确认。')
      if (state === 'expired') {
        sessions.delete(String(e.user_id))
        return this.reply('二维码已过期，重新发 #网易扫码。')
      }

      const cred = await dashenLogin.finish(s.uuid)
      sessions.delete(String(e.user_id))
      Config.modify('config', 'dashen.reportToken', cred.reportToken)
      Config.modify('config', 'dashen.dts', cred.dts)
      Config.modify('config', 'dashen.glUid', cred.glUid)
      Config.modify('config', 'dashen.cookie', cred.cookie)
      return this.reply(`扫码登录成功！已自动保存登录凭据。\nuid: ${cred.glUid}\n数据日期: ${cred.dts}\n现在发 #绑定网易 <角色ID> 绑定角色，就能查战绩了。`)
    } catch (err) {
      return this.reply(`登录失败：${err.message}`)
    }
  }

  status () {
    const c = Config.get('config', 'dashen', {}) || {}
    const filled = ['glToken', 'glUid', 'cookie'].filter(k => c[k])
    return this.reply(`登录配置：${filled.length ? filled.join(' / ') + ' 已填' : '均未配置'}\n扫码会话：${sessions.size} 个进行中`)
  }
}
