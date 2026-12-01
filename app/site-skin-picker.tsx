"use client";
import { SITE_SKINS } from "./site-skins";
import { useSiteSkin } from "./site-skin-provider";

export default function SiteSkinPicker() {
  const { skin, selectSkin, error } = useSiteSkin();
  return <section className="site-skin-picker" aria-label="网站皮肤">
    <header><h1>网站皮肤</h1></header>
    <div className="site-skin-grid">
      {SITE_SKINS.map(option => <article className="site-skin-card" key={option.id}>
        <div className="site-skin-preview">
          <img src={option.preview} alt={option.name + "皮肤预览"} />
          <div className="site-skin-icons" aria-hidden="true">{["chat", "contacts", "announcements", "forum", "game", "settings"].map(name => <img key={name} src={option.assets["nav-icon-iris-" + name]} alt="" />)}</div>
        </div>
        <h2 className="site-skin-name">{option.name}</h2>
        <button className="site-skin-select" type="button" aria-pressed={skin.id === option.id} disabled={skin.id === option.id} onClick={() => selectSkin(option.id)}>{skin.id === option.id ? "✓ 使用中" : "使用此皮肤"}</button>
      </article>)}
    </div>
    {error && <p role="alert">{error}</p>}
  </section>;
}
