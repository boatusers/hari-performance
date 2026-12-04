'use strict';

const HariLegacy = (() => {
  const key = 'pc_reservas_locales';
  const canaryClock = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Atlantic/Canary', calendar: 'gregory', numberingSystem: 'latn',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });
  const hour = 3600000;
  function parts(stamp) {
    const value = Object.fromEntries(canaryClock.formatToParts(stamp).filter(x=>x.type!=='literal').map(x=>[x.type,Number(x.value)]));
    return Date.UTC(value.year,value.month-1,value.day,value.hour,value.minute,value.second);
  }
  function canaryLocalToISO(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
    if (!match) throw Error('Indica una fecha y una hora válidas de Canarias.');
    const [,year,month,day,hourValue,minute] = match.map(Number);
    const date=Date.UTC(year,month-1,day,hourValue,minute), check=new Date(date);
    if (year<1970 || check.toISOString().slice(0,16)!==value) throw Error('Indica una fecha y una hora válidas de Canarias.');
    const samples=[date-36*hour,date,date+36*hour];
    const offsets=new Set(samples.map(t=>parts(t)-t));
    const matches=[...offsets].map(o=>date-o).filter(t=>parts(t)===date);
    if(matches.length!==1) throw Error(matches.length?'Esa hora se repite por el cambio horario en Canarias. Elige otra hora.':'Esa hora no existe por el cambio horario en Canarias. Elige otra hora.');
    return new Date(matches[0]).toISOString();
  }
  function safeLink(input,origin) {
    try {
      if(typeof input!=='string') return null;
      const link = new URL(input,origin);
      const params = link.hash ? new URLSearchParams(link.hash.slice(1)) : link.searchParams;
      return link.origin===origin && link.pathname==='/' && !link.username && !link.password &&
        params.get('r') && params.get('t') ? link.href : null;
    } catch { return null; }
  }
  function clientStorage(){try{return globalThis.localStorage}catch{return null;}}
  function getReservations(storage,origin) {
    try {
      const entries=JSON.parse(storage.getItem(key)||'[]');
      if(!Array.isArray(entries)) return [];
      return entries.filter(item=>item&&typeof item.id==='string'&&typeof item.titulo==='string'&&safeLink(item.url,origin)).slice(0,20);
    } catch { return []; }
  }
  function changeReservation(storage,origin,id,change) {
    try {
      const items=getReservations(storage,origin), old=items.find(item=>item.id===id);
      let keep=items.filter(item=>item.id!==id);
      if(change && (old || change.url)) {
        const updated={...old,...change,id};
        const url=safeLink(updated.url,origin);
        if(!url) return false;
        keep=[{...updated,url},...keep];
      }
      storage.setItem(key,JSON.stringify(keep.slice(0,20)));
      return true;
    } catch { return false; }
  }
  function privateLink(origin,id,token) {
    const url=new URL('/',origin);
    url.hash=new URLSearchParams({r:id,t:token}).toString();
    return url.href;
  }
  return Object.freeze({clientStorage,canaryLocalToISO,safeLink,getReservations,changeReservation,privateLink});
})();
