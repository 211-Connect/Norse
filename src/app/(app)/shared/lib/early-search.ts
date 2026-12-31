export interface EarlySearch {
  typed: string | null;
  submit: boolean;
}

declare global {
  interface Window {
    __earlySearch?: { take: () => EarlySearch };
  }
}

export const EARLY_SEARCH_ATTRIBUTE = 'data-early-search';

export const earlySearchScript = `(function(w){
var held={typed:null,submit:false};
function box(e){return e.target.matches&&e.target.matches('[${EARLY_SEARCH_ATTRIBUTE}]')?e.target:null}
function arrow(e){var s=e.target.closest&&e.target.closest('button[type="submit"]');return s&&s.form&&s.form.querySelector('[${EARLY_SEARCH_ATTRIBUTE}]')}
var on={
input:function(e){var b=box(e);if(b)held.typed=b.value},
keydown:function(e){if(!box(e)||e.key!=='Enter'||e.shiftKey||e.isComposing||e.keyCode===229)return;e.preventDefault();held.submit=true},
mousedown:function(e){if(arrow(e))e.preventDefault()},
click:function(e){if(!arrow(e))return;e.preventDefault();held.submit=true}
};
for(var t in on)w.addEventListener(t,on[t],true);
w.__earlySearch={take:function(){for(var t in on)w.removeEventListener(t,on[t],true);delete w.__earlySearch;return held}};
})(window)`;

export const takeEarlySearch = () => window.__earlySearch?.take();
