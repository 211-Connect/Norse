export interface EarlySearch {
  typed: string | null;
  submit: boolean;
}

declare global {
  interface Window {
    __earlySearch?: { take: () => EarlySearch };
  }
}

const BOX = '[data-testid="search-inline-input"]';
const ARROW = '[data-testid="results-search-submit"]';

export const earlySearchScript = `(function(w,d){
var held={typed:null,submit:false};
function box(e){return e.target.matches&&e.target.matches('${BOX}')?e.target:null}
function arrow(e){return e.target.closest&&e.target.closest('${ARROW}')}
var on={
input:function(e){var b=box(e);if(b)held.typed=b.value},
keydown:function(e){var b=box(e);if(!b||e.key!=='Enter'||e.shiftKey||e.isComposing)return;e.preventDefault();held.typed=b.value;held.submit=true},
mousedown:function(e){if(arrow(e))e.preventDefault()},
click:function(e){if(!arrow(e))return;e.preventDefault();held.typed=d.querySelector('${BOX}').value;held.submit=true}
};
for(var t in on)w.addEventListener(t,on[t],true);
w.__earlySearch={take:function(){for(var t in on)w.removeEventListener(t,on[t],true);delete w.__earlySearch;return held}};
})(window,document)`;

export const takeEarlySearch = () => window.__earlySearch?.take();
