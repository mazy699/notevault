export const PREVIEW_LINK_MESSAGE = "notevault-preview-link";
export const PREVIEW_THEME_MESSAGE = "notevault-preview-theme";

export type PreviewTheme = "dark" | "light";
export type PreviewMode = "web" | "desktop";

const PREVIEW_THEME_CSS = `
:root[data-notevault-theme="dark"] {
  color-scheme: dark !important;
  color: #d7dadd !important;
  background-color: #1e1f22 !important;
}
:root[data-notevault-theme="dark"] body {
  color: #d7dadd !important;
  background-color: #1e1f22 !important;
}
:root[data-notevault-theme="dark"] .nv-preview-theme-surface {
  background-color: #232428 !important;
}
:root[data-notevault-theme="dark"] .nv-preview-theme-foreground {
  color: #d7dadd !important;
}
:root[data-notevault-theme="dark"] a.nv-preview-theme-foreground {
  color: #a99aff !important;
}
:root[data-notevault-theme="light"] {
  color-scheme: light !important;
  color: #24292f !important;
  background-color: #ffffff !important;
}
:root[data-notevault-theme="light"] body {
  color: #24292f !important;
  background-color: #ffffff !important;
}
:root[data-notevault-theme="light"] .nv-preview-theme-surface {
  background-color: #f7f8fa !important;
}
:root[data-notevault-theme="light"] .nv-preview-theme-foreground {
  color: #24292f !important;
}
:root[data-notevault-theme="light"] a.nv-preview-theme-foreground {
  color: #5a48c2 !important;
}`;

export function buildPreviewScript(mode: PreviewMode): string {
  return `<script>(function(){
var LINK_TAG=${JSON.stringify(PREVIEW_LINK_MESSAGE)};
var THEME_TAG=${JSON.stringify(PREVIEW_THEME_MESSAGE)};
var MODE=${JSON.stringify(mode)};
var THEME_CSS=${JSON.stringify(PREVIEW_THEME_CSS)};
var activeTheme=null;
var observer=null;
function isExt(h){return /^(https?:|mailto:|\\/\\/)/i.test(h)}
function anchor(t){while(t&&t.nodeName!=="A")t=t.parentElement;return t}
function go(e){var a=anchor(e.target);if(!a)return;var h=a.getAttribute("href");if(!h||h.charAt(0)==="#")return;e.preventDefault();if(MODE==="web"&&isExt(h)){try{window.open(h,"_blank","noopener,noreferrer")}catch(_){}}else{try{window.parent.postMessage({__nv:LINK_TAG,href:h},"*")}catch(_){}}}
function parseColor(value){var m=value.match(/^rgba?\\(([^)]+)\\)$/i);if(!m)return null;var p=m[1].split(/[,/\\s]+/).filter(Boolean).map(Number);if(p.length<3||p.slice(0,3).some(function(n){return !isFinite(n)}))return null;return{r:p[0],g:p[1],b:p[2],a:p.length>3&&isFinite(p[3])?p[3]:1}}
function luminance(c){function channel(n){n/=255;return n<=.04045?n/12.92:Math.pow((n+.055)/1.055,2.4)}return .2126*channel(c.r)+.7152*channel(c.g)+.0722*channel(c.b)}
function contrast(a,b){var x=luminance(a),y=luminance(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
function skip(el){return /^(IMG|VIDEO|CANVAS|SVG|IFRAME|PICTURE|SOURCE)$/.test(el.tagName)||!!el.closest("svg")}
function backgroundFor(el,fallback){for(var n=el;n&&n.nodeType===1;n=n.parentElement){var c=parseColor(window.getComputedStyle(n).backgroundColor);if(c&&c.a>=.95)return c}return fallback}
function applyTheme(theme){
 if(theme!=="dark"&&theme!=="light")return;
 activeTheme=theme;
 var root=document.documentElement;
 root.setAttribute("data-notevault-theme",theme);
 root.style.colorScheme=theme;
 var style=document.getElementById("notevault-theme-style");
 if(!style){style=document.createElement("style");style.id="notevault-theme-style";style.textContent=THEME_CSS;(document.head||root).appendChild(style)}
 var nodes=document.body?document.body.querySelectorAll("*"):[];
 for(var i=0;i<nodes.length;i++){nodes[i].classList.remove("nv-preview-theme-surface","nv-preview-theme-foreground")}
 var fallback=theme==="dark"?{r:30,g:31,b:34,a:1}:{r:255,g:255,b:255,a:1};
 for(var j=0;j<nodes.length;j++){
  var el=nodes[j];if(skip(el))continue;
  var bg=parseColor(window.getComputedStyle(el).backgroundColor);
  if(bg&&bg.a>=.95&&(theme==="dark"?luminance(bg)>.88:luminance(bg)<.08))el.classList.add("nv-preview-theme-surface");
 }
 for(var k=0;k<nodes.length;k++){
  var item=nodes[k];if(skip(item))continue;
  var fg=parseColor(window.getComputedStyle(item).color);
  if(fg&&contrast(fg,backgroundFor(item,fallback))<4.5)item.classList.add("nv-preview-theme-foreground");
 }
 if(!observer&&document.body&&window.MutationObserver){
  observer=new window.MutationObserver(function(){if(activeTheme)applyTheme(activeTheme)});
  observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["style"]});
 }
}
window.addEventListener("message",function(e){if(e.source!==window.parent)return;var d=e.data;if(d&&d.__nv===THEME_TAG)applyTheme(d.theme)});
document.addEventListener("click",function(e){if(e.defaultPrevented||e.button!==0)return;go(e)},true);
document.addEventListener("auxclick",function(e){if(e.button!==1)return;go(e)},true);
document.addEventListener("DOMContentLoaded",function(){if(activeTheme)applyTheme(activeTheme)});
})();</script>`;
}

export function injectPreviewScript(html: string, mode: PreviewMode): string {
  const script = buildPreviewScript(mode);
  const idx = html.toLowerCase().lastIndexOf("</body>");
  if (idx === -1) return html + script;
  return html.slice(0, idx) + script + html.slice(idx);
}
