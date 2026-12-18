export const THEME_STORAGE_KEY = "theme";
export const THEME_INIT_SCRIPT = `(()=>{let t="system";try{t=localStorage.getItem("${THEME_STORAGE_KEY}")??"system"}catch{}document.documentElement.dataset.theme=t==="light"||t==="dark"?t:"system"})();`;
