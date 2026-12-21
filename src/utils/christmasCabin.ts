export interface CabinContent {
  title: string; invitation: string; palette: 'pine' | 'midnight' | 'rose';
  objects: { name: string; text: string }[];
  memories: { title: string; text: string; note: string }[];
  game: { title: string; intro: string; pairs: { label: string; text: string }[]; ending: string };
  secret: string;
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim();
export function isCabinContent(v: unknown): v is CabinContent {
  if (!record(v) || !text(v.title) || !text(v.invitation) || !['pine', 'midnight', 'rose'].includes(String(v.palette)) || !text(v.secret)) return false;
  if (!Array.isArray(v.objects) || v.objects.length !== 5 || !v.objects.every(o => record(o) && text(o.name) && text(o.text))) return false;
  if (!Array.isArray(v.memories) || v.memories.length !== 4 || !v.memories.every(m => record(m) && text(m.title) && text(m.text) && text(m.note))) return false;
  const g = v.game;
  return record(g) && text(g.title) && text(g.intro) && text(g.ending) && Array.isArray(g.pairs) && g.pairs.length === 4 && g.pairs.every(p => record(p) && text(p.label) && text(p.text)) && new Set(g.pairs.map(p => (p as {label: string}).label.trim())).size === 4;
}
export const CABIN_PROMPT = `你正在为角色制作一份内容充分的圣诞互动小屋，程序负责精致画面和交互，你只填写内容，不能返回HTML或代码。
用角色自己的口吻，基于双方人设、绑定世界书、记忆和最近聊天，让探索物件、回忆、游戏、最终礼物与信互相呼应。不是资料总结，不复述提示词，不用通用情话凑数。只使用当前角色知道的信息；没有共同往事时写对当下的观察与未来提议，明确是设想，不捏造回忆或原话，不预设恋爱。
丰富度由整个作品的具体内容保证，每次开口的长短由角色自己决定，不设字数要求。不善言辞的人可以只留一句批注，遇到真正想说的事也可以展开长信。不要为了填满模块而重复同一个意思，各处应提供不同的发现。
允许符合人设的吐槽、打趣、直接、认真、笨拙或嘴硬，也可以只是解释物件怎么用；不要把所有角色写成温柔文案作者，不要求每段升华成陪伴、治愈或人生建议。用角色平时的用词、句式和表达分寸，不强行散文化；称呼、亲密程度与当前关系一致。模块标题不必照搬圣诞套话。来信是角色此刻真正想对对方说的话，不是总结前面所有模块。
额外返回 cabin 对象：{title:作品名,invitation:角色留下的入场话语,palette:pine或midnight或rose,objects:[{name:物件名称,text:角色批注}],memories:[{title:片段标题,text:片段正文,note:现在想补充的话}],game:{title:游戏标题,intro:角色口吻的玩法说明,pairs:[{label:不同的简短名称,text:找到这件纪念物时的话}],ending:完成后的回应},secret:隐藏彩蛋}。
objects 必须恰好5件，对应窗边、桌面、书架、树下、壁炉五处；memories 恰好4页；game.pairs 恰好4项且label不同。游戏是翻牌寻找相同图案，不能假称有输入、计时或其他规则。保留完整模块，让物件、片段、纪念物和礼物围绕同一个有依据的心意相互联系，不机械罗列资料。`;

/** Fictional sample, never mixed into a character's saved gift. */
export const CABIN_DEMO: CabinContent = {
  title: '把冬夜留在窗外', palette: 'pine',
  invitation: '雪还在下，门没有锁。进来以后先别急着找礼物——我把准备它时想到的事情，也一起放进屋里了。桌上那杯是你的，温度应该刚好。今晚有时间的话，就慢慢看吧。',
  objects: [
    { name: '窗边的灯', text: '这盏灯没有很亮。我试过把屋里所有灯都打开，后来又关掉了一半。雪夜不需要照得像白天，坐在窗边能看清书页、能看见杯口的热气，就足够了。你可以再点一下屋里的灯，选自己喜欢的亮度。' },
    { name: '热可可', text: '奶泡有点歪，第二次做也没能好到哪里去，所以决定就这样端给你。旁边留了一小碟糖，没有替你加。今天从喝什么开始，到什么时候拆礼物，都由你自己决定。杯垫下还压着一张纸，等会儿可以翻翻。' },
    { name: '冬日小册', text: '这本册子装的不是重大事件。窗上的水汽、拆包装时留下的细绳，还有写到一半划掉的句子，也都可以有自己的位置。书页可以向前翻，也可以回头看，不必一口气读完。' },
    { name: '松枝包装', text: '包装纸裁小了，接缝藏在背面。原本想重新包，后来觉得带着这点痕迹也不错。松枝是真的，丝带可以留下来夹书。里面的东西要稍后亲手拆开，我想看它一点一点露出来。' },
    { name: '炉边便笺', text: '炉边的椅子留了一张空的。如果不想说话，就坐着听一会儿柴火。屋里藏着四组小图案，愿意的话可以把它们配成对；找齐以后，还有几句话。没有倒计时，翻错也没关系。' },
  ],
  memories: [
    { title: '一张尚未写满的纸', text: '这是示例小屋里的第一张纸。它没有假装记得你的往事，只留了一块干净的位置。正式礼物里，这一页会由角色根据真实的相处资料写下。也许只是一句随口说的话，也许是一件当时没来得及回应的小事。', note: '重要的不是把每一天记全，而是有些微小的时刻，终于有机会被好好接住。' },
    { title: '关于那杯热饮', text: '设想今晚刚好有一点空闲，我们可以试着做杯热饮。一人负责看锅，一人负责尝味道。糖放多了也不需要拯救成完美作品，重新添一点牛奶，或者坦然承认这次失败，都算一个可以继续过下去的夜晚。', note: '这是未来的一个小提议，不是已经发生的回忆。想不想尝试，都可以慢慢决定。' },
    { title: '把声音放轻', text: '如果你今天已经听了太多话，这里可以安静一点。书页不催着翻，灯也不催着关。我们可以各自做自己的事情，偶尔抬头看一眼窗外。节日不一定要安排得很满，空白也可以是特意准备的一部分。', note: '这张纸留给不想热闹的时刻。愿这个小空间，刚好容得下你自己的节奏。' },
    { title: '留到下一页', text: '最后一页没有写结束。明天或许会有新的天气、新的打算，也可能只是同样普通的一天。无需现在许下很大的愿望。如果愿意，我们可以从下次再点亮这盏灯开始，让这个小屋有一个还能回来的入口。', note: '这一页写的是邀请。它不会替你承诺什么，只把下一次见面的可能，轻轻留在这里。' },
  ],
  game: { title: '找回冬夜的小东西', intro: '翻开卡片，找出四组相同的图案。每找回一组，就能读到夹在里面的便笺。没有时间限制，慢慢找就好。', pairs: [
    {label:'松枝',text:'松枝是包装留下来的。等节日过去，夹在书里，也许还会留下一点冬天的气味。'},
    {label:'灯火',text:'这盏灯可以反复打开。有些东西不需要很盛大，只需要在你想起的时候还亮着。'},
    {label:'雪花',text:'雪花在手心留不住，就让它留在这张小卡片上吧。你找到它了，这也是今晚的一点收获。'},
    {label:'信封',text:'最后找回的是信封。里面的话已经写好了，等你拆开礼物以后，可以坐下来慢慢读。'},
  ], ending: '四样小东西都找回来了。谢谢你愿意在这里多待一会儿。现在去看看那份包装不太整齐的礼物吧，最后一封信也在等你。' },
  secret: '你找到这颗小星星了。其实没什么宏大的秘密，只是准备这间屋子的时候，觉得应该多留一句：如果今天过得不怎么样，也不妨碍你收下礼物。',
};
