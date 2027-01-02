(() => {
  const start = Date.parse('2027-01-01T00:00:00+03:00');
  const end = Date.parse('2027-01-31T00:00:00+03:00');
  const root = document.documentElement;
  let timer;
  let snow;
  function sync() {
    clearTimeout(timer);
    const now = Date.now();
    if (now < start || now >= end) {
      root.classList.remove('ka-winter');
      snow?.remove();
      snow = undefined;
      return;
    }
    if (!snow) {
      root.classList.add('ka-winter');
      snow = document.createElement('div');
      snow.id = 'ka-snow';
      snow.setAttribute('aria-hidden','true');
      for (let n=0; n<38; n++) {
        const flake = document.createElement('i');
        flake.style.cssText = 'left:'+((n*37)%101)+'%;animation-duration:'+(10+n%11)+'s;animation-delay:-'+(n*1.61%17)+'s;--size:'+(2+n%4)+'px;';
        if (n%7===0) flake.textContent='❄';
        snow.appendChild(flake);
      }
      document.body.appendChild(snow);
    }
    snow.hidden = document.hidden;
    timer = setTimeout(sync, Math.min(end-now, 3600000));
  }
  sync();
  window.addEventListener('pageshow',sync);
  document.addEventListener('visibilitychange',sync);
})();
