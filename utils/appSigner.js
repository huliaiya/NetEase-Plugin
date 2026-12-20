import Config from '#components/Config.js'

export const SIGNER_GROUP_LINK = 'https://qun.qq.com/universal-share/share?ac=1&authKey=HacscituJZCd47Kvsqjlkj2CoO3KmSgC03bx8FXbqF%2FE%2FKS4a53e2S8J%2BSxz%2Fbmv&busi_data=eyJncm91cENvZGUiOiI4NjM2NDQ1MzYiLCJ0b2tlbiI6IlIvODlmbE5nSWVHc2hVMU01ZVROcDdkTG5mcFpDWU95SlF0NHV6S1FHQjc0a3RJMG4yL0xWcXFLUmpCZnZXTHEiLCJ1aW4iOiIzODEyODA4NTI1In0%3D&data=V3eomZSIq1ra5kxJJnYNL28cqgcQmMSy7wybSiVxBuk4JG9sUZR7g8erzYyQYTyNHQv-L8D3hQRLS52Pvbp2pg&svctype=4&tempid=h5_group_info'
export const SIGNER_GROUP_HINT = `需要签名服务地址请加 QQ 群 863644536：${SIGNER_GROUP_LINK}`
export const SIGNER_MISSING_TEXT = `当前还未配置签名服务地址，签到等功能需要它。\n${SIGNER_GROUP_HINT}`

export function signerBase () {
  return String(Config.get('config', 'appSignerUrl', '') || '').trim().replace(/\/+$/, '')
}

export default { signerBase }
