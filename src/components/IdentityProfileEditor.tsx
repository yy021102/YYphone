import { useState } from 'react';
import type { IdentityProfile, IdentitySession, IdentitySetup } from '../utils/identitySimulator';

export function IdentityProfileEditor({ session, disabled, onSave, onClose }: { session: IdentitySession; disabled: boolean; onSave: (setup: IdentitySetup, profile: IdentityProfile) => Promise<boolean>; onClose: () => void }) {
  const [editing, setEditing] = useState(false);
  const [setup, setSetup] = useState(session.setup), [profile, setProfile] = useState(session.profile);
  const [saving, setSaving] = useState(false);
  const setupFields = [['title','世界名称'],['world','世界与时代'],['playerIdentity','我的身份设定'],['characterIdentity','角色身份设定'],['relation','初始关系与相遇场景']] as const;
  const profileFields = [['core','本世界的核心性格'],['characterBackground','角色身份档案'],['playerBackground','玩家身份档案'],['relationship','本世界的关系'],['opening','开场参考']] as const;
  return <section className="identity-profile" aria-label="当前世界身份档案"><span className="identity-eyebrow">IDENTITY ARCHIVE</span><h2>{session.setup.title}</h2>
    {editing ? <form className="identity-profile-form" onSubmit={async e => { e.preventDefault(); if (saving || disabled) return; setSaving(true); try { if (await onSave(setup, profile)) setEditing(false); } finally { setSaving(false); } }}>
      <p className="identity-hint">保存后的档案会用于后续每轮生成；已有对话和开场消息保持原记录。</p>
      {setupFields.map(([key,label]) => <label key={key}>{label}<textarea aria-label={label} required rows={key === 'title' ? 1 : 3} disabled={disabled || saving} value={setup[key]} onChange={e => setSetup(current => ({ ...current, [key]: e.target.value }))}/></label>)}
      {profileFields.map(([key,label]) => <label key={key}>{label}<textarea aria-label={label} required rows={4} disabled={disabled || saving} value={profile[key]} onChange={e => setProfile(current => ({ ...current, [key]: e.target.value }))}/></label>)}
      <div className="identity-profile-actions"><button type="submit" disabled={disabled || saving}>{saving ? '保存中…' : '保存档案'}</button><button type="button" disabled={saving} onClick={() => setEditing(false)}>取消</button></div>
    </form> : <>
      {[...setupFields.map(([key,label]) => [label, session.setup[key]]), ...profileFields.map(([key,label]) => [label, session.profile[key]])].map(([label,text]) => <div key={label}><h3>{label}</h3><p>{text}</p></div>)}
      <div className="identity-profile-actions"><button disabled={disabled} onClick={() => { setSetup({ ...session.setup }); setProfile({ ...session.profile }); setEditing(true); }}>编辑档案</button><button onClick={onClose}>收起档案，继续对话</button></div>
    </>}
  </section>;
}
