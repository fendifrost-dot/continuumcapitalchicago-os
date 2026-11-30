/**
 * Runs before Lovable's deferred /__l5e/events script. That script autocaptures
 * clicks and posts them, but it returns immediately when this version is set,
 * and any script tag it was injected as is removed so it is not in the DOM.
 * The static "Edit with Lovable" badge is left alone.
 */
export const DISABLE_LOVABLE_EVENTS_SCRIPT = `(function(){var events=window.__lovableEvents||{};events.__userAppEventsSdkVersion="disabled";window.__lovableEvents=events;function strip(node){if(!node||node.nodeType!==1)return;var src=node.tagName==="SCRIPT"?node.getAttribute("src")||"":"";if(src.indexOf("/__l5e/")!==-1){node.remove();return;}if(node.querySelectorAll){node.querySelectorAll('script[src*="/__l5e/"]').forEach(function(el){el.remove();});}}var observer=new MutationObserver(function(records){records.forEach(function(record){record.addedNodes.forEach(strip);});});observer.observe(document.documentElement,{childList:true,subtree:true});strip(document.documentElement);})();`;
