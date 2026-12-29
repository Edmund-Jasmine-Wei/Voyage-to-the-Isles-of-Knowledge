'use strict';
/* 知屿行舟 · 英文叠加词表（outbox 组）—— 离线写队列与设置页待处理清单（outbox.js）
   纪律：值纯文本（无中文、无 HTML）；占位符 {x} 与 key 对称；未收录回落中文。 */
registerLang('en',{
  /* —— 入队错误（outboxPush 抛出） —— */
  '离线队列需要已登录的账号，游客与本机模式不排队。':'The offline queue needs a signed-in account; guest mode and local mode do not queue.',
  '该操作不在离线同步白名单内，请联网后重试。':'This action is not allowed in the offline sync list. Reconnect and try again.',
  '这条记录无法离线保存，请联网后重试。':'This record could not be saved offline. Reconnect and try again.',
  '这条记录超过 {n} KB，离线不排队，请联网后重试。':'This record is over {n} KB, so it will not be queued offline. Reconnect and try again.',
  '离线队列已满（上限 {n} 条），请先联网同步，再继续写入。':'The offline queue is full (limit {n} records). Sync online first, then keep writing.',
  '离线队列写入本地存储失败，这条记录未保存，请重试。':'Failed to write the offline queue to local storage. This record was not saved; please try again.',
  '服务器返回了状态 {n}。':'The server returned status {n}.',

  /* —— 待处理清单（设置页） —— */
  '没有待处理的记录。':'No records waiting to be processed.',
  '记录':'Record',
  '补传失败。':'Sync failed.',
  '用我的':'Use mine',
  '用服务器版本':'Use server version',
  '重试':'Retry',
  '丢弃':'Discard',
  '练习记录':'Practice record',
  '潮汐排期':'Tide schedule',
  '法庭留档':'Court archive',
  '考点校对':'Review point edits',
  '称呼设置':'Name settings',

  /* —— 登出确认门（队列非空） —— */
  '有未同步的记录':'Unsynced records',
  '本机还有':'This device still has',
  '条记录未同步到服务器。退出登录不会删除它们（保存在本机浏览器里），联网后会自动补传；':'records not synced to the server. Signing out will not delete them (they stay in this browser), and they will sync automatically once you are back online;',
  '如果想先同步干净，请等待联网同步后再退出。':'If you want them synced first, wait for online sync before signing out.',
  '等待同步':'Wait for sync',
  '仍要退出':'Sign out anyway',
});
