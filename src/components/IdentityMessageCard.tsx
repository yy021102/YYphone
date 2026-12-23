import { useState } from 'react';
import type { IdentityMessage } from '../utils/identitySimulator';
import { identityMessageVersions } from '../utils/identityMessageActions';

export function IdentityMessageCard({ message, layer, name, disabled, hasFollowing, onEdit, onDelete, onRegenerate, onSelect }: { message: IdentityMessage; layer: number; name: string; disabled: boolean; hasFollowing: boolean; onEdit: (text:string)=>Promise<boolean>; onDelete: ()=>Promise<boolean>; onRegenerate: (keepCurrent:boolean)=>void; onSelect: (index:number)=>void }) {
  const [editing,setEditing]=useState(false),[text,setText]=useState(message.content),[deleting,setDeleting]=useState(false);
  const versions=identityMessageVersions(message),selected=message.versionIndex??0;
  return <article className={`identity-message is-${message.role} is-${message.mode??'offline'}`} aria-label={`第${layer}层${message.role==='user'?'玩家消息':'角色回复'}`}>
    <small>{name} · {(message.mode??'offline')==='online'?'线上':'线下'}</small>
    {editing ? <form className="identity-message-editor" onSubmit={async e=>{e.preventDefault();if(!disabled && await onEdit(text))setEditing(false);}}><textarea aria-label="编辑消息内容" rows={6} value={text} disabled={disabled} onChange={e=>setText(e.target.value)}/><div><button type="submit" disabled={disabled||!text.trim()}>保存修改</button><button type="button" disabled={disabled} onClick={()=>setEditing(false)}>取消编辑</button></div></form> : <div className="identity-message-body">{message.content}</div>}
    {!editing && <div className="identity-message-tools">
      {message.role==='assistant' && versions.length>1 && <span className="identity-version-controls"><button type="button" aria-label="上一个回复版本" disabled={disabled||selected===0} onClick={()=>onSelect(selected-1)}>‹</button><span>版本 {selected+1}/{versions.length}</span><button type="button" aria-label="下一个回复版本" disabled={disabled||selected===versions.length-1} onClick={()=>onSelect(selected+1)}>›</button></span>}
      <button type="button" disabled={disabled} onClick={()=>{setText(message.content);setEditing(true);setDeleting(false);}}>编辑</button>
      <button type="button" disabled={disabled} onClick={()=>setDeleting(v=>!v)}>删除</button>
      {message.role==='assistant' && <><button type="button" disabled={disabled} onClick={()=>onRegenerate(false)}>重新生成</button><button type="button" disabled={disabled} onClick={()=>onRegenerate(true)}>另生成一版</button></>}
    </div>}
    {deleting && <div className="identity-message-delete"><p>删除当前剧情中的这条消息？其他消息会保留。</p><button type="button" disabled={disabled} onClick={async()=>{if(await onDelete())setDeleting(false);}}>确认删除</button><button type="button" disabled={disabled} onClick={()=>setDeleting(false)}>取消</button></div>}
    {message.role==='assistant' && hasFollowing && versions.length>1 && <small className="identity-branch-note">切换此回复会恢复对应的后续剧情，各版本分别保留。</small>}
  </article>;
}
