/*
 * Frida 脚本：hook网易大神 App 的 HTTP 层，抓请求头里的 gl-token / gl-uid / gl-deviceid。
 * 用法（root 手机 + frida-server 已运行）：
 *   frida -U -f com.netease.godlikelite -l hook_token.js --no-pause
 * 然后打开战绩页，token 会打印在终端。
 *
 * 原理：hook java.net.URL / okhttp 的 Header 构造，匹配 gl- 开头的头。
 * 不依赖具体类名，用宽泛匹配兜底。
 */
Java.perform(function () {
  console.log('[*] hook 启动，等待网络请求...')

  // 方案一：hook okhttp3.Headers（最常见）
  try {
    var Headers = Java.use('okhttp3.Headers')
    var builder = Headers.Builder.class
    builder.add.implementation = function (name, value) {
      var n = String(name)
      if (n.toLowerCase().indexOf('gl-') === 0) {
        console.log('[OKHTTP] ' + n + ': ' + value)
      }
      return this.add(name, value)
    }
    console.log('[+] okhttp3.Headers.Builder.add 已 hook')
  } catch (e) {
    console.log('[-] okhttp hook 失败: ' + e)
  }

  // 方案二：hook Map.put（有些用 HashMap 存 header）
  try {
    var HashMap = Java.use('java.util.HashMap')
    HashMap.put.implementation = function (k, v) {
      var key = String(k)
      if (key.toLowerCase().indexOf('gl-token') >= 0 || key.toLowerCase().indexOf('gl-uid') >= 0) {
        console.log('[MAP] ' + key + ': ' + v)
      }
      return this.put(k, v)
    }
    console.log('[+] HashMap.put 已 hook')
  } catch (e) {
    console.log('[-] HashMap hook 失败: ' + e)
  }

  // 方案三：直接从 SharedPreferences dump（token 常明文存这里）
  try {
    var SharedPrefsImpl = Java.use('android.app.SharedPreferencesImpl')
    Java.choose('android.app.SharedPreferencesImpl', {
      onMatch: function (inst) {
        try {
          var map = inst.mMap.value
          var it = map.entrySet().iterator()
          while (it.hasNext()) {
            var entry = it.next()
            var k = String(entry.getKey())
            if (k.toLowerCase().indexOf('token') >= 0 || k.toLowerCase().indexOf('uid') >= 0 || k.toLowerCase().indexOf('device') >= 0) {
              console.log('[SP] ' + k + ' = ' + String(entry.getValue()))
            }
          }
        } catch (e) {}
      },
      onComplete: function () {}
    })
    console.log('[+] SharedPreferences dump 已执行')
  } catch (e) {
    console.log('[-] SP hook 失败: ' + e)
  }
})
