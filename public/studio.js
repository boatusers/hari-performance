import { HARI_STUDIO_CONFIG as config } from './studio-config.js';

const CANARY = 'Atlantic/Canary';
const dateLabel = new Intl.DateTimeFormat('es-ES', { timeZone: CANARY, dateStyle: 'medium', timeStyle: 'short' });
const partsFormat = new Intl.DateTimeFormat('en-CA', { timeZone: CANARY, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const clean = value => String(value ?? '').trim();
const uuid = value => /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(clean(value));
const when = value => Number.isFinite(Date.parse(value)) ? dateLabel.format(new Date(value)) : 'Fecha no disponible';
const statusNames = { confirmed: 'Confirmada', waitlisted: 'En lista de espera', cancelled: 'Cancelada', attended: 'Asistencia registrada' };

export function canaryLocalToUTC(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error('Introduce una fecha y hora válidas.');
  const wanted = match.slice(1).map(Number);
  const [year, month, day, hour, minute] = wanted;
  if (year < 2020 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) throw new Error('Introduce una fecha y hora válidas.');
  const base = Date.UTC(year, month - 1, day, hour, minute);
  const candidates = [-120, -60, 0, 60, 120].map(offset => new Date(base - offset * 60000)).filter(date => {
    const actual = Object.fromEntries(partsFormat.formatToParts(date).map(({ type, value }) => [type, Number(value)]));
    return [actual.year, actual.month, actual.day, actual.hour, actual.minute].every((part, index) => part === wanted[index]);
  });
  if (candidates.length !== 1) throw new Error('Hora inexistente o ambigua en Canarias. Elige otra hora.');
  return candidates[0].toISOString();
}
const icsEscape = val => String(val).replace(/[\\;]/g, '\\$&').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n').replace(/[\x00-\x1f\x7f]/g, '');
const foldICS = line => {
  const size = new TextEncoder();
  const result = [''];
  let bytes = 0;
  for (const char of line) {
    const length = size.encode(char).length;
    if (bytes + length > 75) { result.push(' '); bytes = 1; }
    result[result.length - 1] += char;
    bytes += length;
  }
  return result.join('\r\n');
};
const icsDate = date => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
export function buildICS(session, host, now = new Date()) {
  if (!uuid(session.id) || !/^[a-z0-9.-]+$/i.test(host)) throw new Error('No se puede generar este calendario.');
  const starts = new Date(session.starts_at);
  if (!Number.isFinite(starts.getTime())) throw new Error('La clase no tiene una hora válida.');
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//HARI Performance//Agenda//ES','BEGIN:VEVENT',
    'UID:' + session.id + '@' + host,'DTSTAMP:' + icsDate(now),'DTSTART:' + icsDate(starts),
    'DTEND:' + icsDate(new Date(starts.getTime() + (Number.isInteger(session.duration_minutes) && session.duration_minutes >= 5 && session.duration_minutes <= 480 ? session.duration_minutes : 60) * 60000)),
    'SUMMARY:' + icsEscape(session.title),'END:VEVENT','END:VCALENDAR',''].map(foldICS).join('\r\n');
}

export function publicLogoUrl(value) {
  const input = clean(value);
  if (!input || input.length > 500 || !/^https:\/\//i.test(input) || /[\s\\\u0000-\u001f\u007f]/.test(input)) return null;
  try {
    const url = new URL(input);
    const hostname = url.hostname.toLowerCase();
    const publicName = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/i.test(hostname)
      && !/\.(?:localhost|local|internal|test|invalid|example|home|lan|onion|intranet|arpa)$/i.test(hostname);
    if (!publicName || url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash || url.href.length > 500) return null;
    return url.href;
  } catch { return null; }
}

function showStudioLogo(logoUrl, studioName) {
  const logo = $('studio-logo');
  const src = publicLogoUrl(logoUrl);
  const fallback = () => {
    logo.onerror = null;
    logo.alt = 'HARI Performance';
    logo.src = './logo.png';
  };
  if (!src) return fallback();
  logo.onerror = fallback;
  logo.alt = 'Logo de ' + studioName;
  logo.src = src;
}

function validConfig(value) {
  try {
    const url = new URL(value.url);
    return value.enabled === true && url.protocol === 'https:' && /^[a-z0-9]{20}\.supabase\.co$/.test(url.hostname)
      && !url.port && !url.search && !url.hash && !url.username && !url.password && (url.pathname === '/' || !url.pathname)
      && /^sb_publishable_[a-z\d_-]+$/i.test(value.publishableKey);
  } catch { return false; }
}

let db, currentUser, activeStudio, availableStudios = new Map(), pendingInvite = '', requestNumber = 0;
const ownerSetupRequested = () => new URLSearchParams(location.search).get('activar') === '1';
const $ = id => document.getElementById(id);
function el(tag, value = '', className = '') {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  if (className) node.className = className;
  return node;
}
function status(message, error = false) {
  $('status').textContent = message;
  $('status').setAttribute('role', error ? 'alert' : 'status');
}
function controlledError(result) {
  if (result?.error) throw new Error('No se pudo completar. Comprueba los permisos, la conexión o la disponibilidad.');
  return result?.data;
}
const scalar = data => Array.isArray(data) ? data[0] : data;
function button(label, work, extra = 'secondary') {
  const b = el('button', label, extra);
  b.type = 'button';
  b.addEventListener('click', () => busy(b, work));
  return b;
}
async function busy(target, work) {
  if (target.disabled) return;
  target.disabled = true;
  try { await work(); }
  catch (error) { status(error instanceof Error ? error.message : 'Algo no ha salido bien.', true); }
  finally { target.disabled = false; }
}
function attachForm(form, work) {
  form.addEventListener('submit', event => {
    event.preventDefault();
    const target = form.querySelector('button[type="submit"]');
    void busy(target, async () => {
      const fields = Object.fromEntries(new FormData(form));
      await work(fields, form);
    });
  });
}
function form(fields, labelText, work) {
  const node = el('form');
  for (const [name,text,settings] of fields) {
    const label = el('label',text);
    const input = el(settings.options ? 'select' : settings.type === 'textarea' ? 'textarea' : 'input');
    input.name = name;
    const { options, ...attrs } = settings;
    for (const [key,val] of Object.entries(attrs)) {
      if (key === 'type' && val === 'textarea') continue;
      if (val === true) input.setAttribute(key,'');
      else if (val !== false) input.setAttribute(key,val);
    }
    for (const [value,title] of options ?? []) {
      const option = el('option',title);
      option.value = value;
      input.append(option);
    }
    label.append(input);
    node.append(label);
  }
  const submit = el('button', labelText);
  submit.type = 'submit';
  node.append(submit);
  attachForm(node, work);
  return node;
}
function card(title, description = '') {
  const node = el('section','','card');
  node.append(el('h2',title));
  if (description) node.append(el('p',description,'muted'));
  return node;
}
const record = (title, detail = '') => {
  const node = el('article','','record');
  node.append(el('h3',title));
  if (detail) node.append(el('p',detail,'muted'));
  return node;
};
const list = (container, items, build) => {
  if (!items.length) { container.append(el('p','Aquí todavía no hay registros.','muted')); return; }
  const holder = el('div','','list');
  for (const item of items) holder.append(build(item));
  container.append(holder);
};
const optionsOf = (items, col, label) => [['','Selecciona…'], ...items.map(item => [item[col],label(item)])];
const textInput = (max = 80) => ({ required: true, maxlength: max });
const quantity = (max, min = 1) => ({type:'number', step:1, required:true, min,max});
function boundedNumber(field, min, max) {
  const value = Number(field);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error('Revisa la cantidad.');
  return value;
}
function boundedText(field, min = 1, max = 120) {
  const value = clean(field);
  if (value.length < min || value.length > max) throw new Error('Revisa el texto introducido.');
  return value;
}

function exportCalendar(session) {
  const data = buildICS(session, location.hostname);
  const url = URL.createObjectURL(new Blob([data], {type:'text/calendar;charset=utf-8'}));
  const link = el('a');
  link.href = url;
  link.download = 'hari-sesion.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),2000);
}
function whatsappLink(session) {
  const a = el('a', 'Compartir por WhatsApp', 'button secondary');
  // Se abre un borrador en el dispositivo. No utiliza datos del alumno ni envía mensajes.
  a.href = 'https://wa.me/?text=' + encodeURIComponent('Sesión de HARI: ' + session.title + ' · ' + when(session.starts_at) + ' (hora Canarias).');
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}
async function mutate(action, message, studio = activeStudio) {
  const data = controlledError(await action());
  if (studio === activeStudio) {
    await renderStudio(studio);
    status(typeof message === 'function' ? message(scalar(data)) : message);
  }
}
async function loadMembership(preferred) {
  const result = await db.from('hari_members').select('studio_id,role,display_name').eq('user_id',currentUser.id).limit(50);
  const rows = controlledError(result) ?? [];
  const ids = [...new Set(rows.map(item => item.studio_id))];
  const studios = ids.length ? controlledError(await db.from('hari_studios').select('id,slug,name,color,logo_url').in('id',ids)) : [];
  availableStudios = new Map((studios ?? []).flatMap(studio => {
    const member = rows.find(row => row.studio_id === studio.id && ['trainer','client'].includes(row.role));
    return member ? [[studio.id,{...studio,role:member.role}]] : [];
  }));
  const selection = $('studio-selection');
  selection.replaceChildren();
  for (const studio of availableStudios.values()) {
    const option = el('option',studio.name);
    option.value = studio.id;
    selection.append(option);
  }
  if (!availableStudios.size) {
    activeStudio = undefined;
    $('workspace').replaceChildren();
    $('workspace').hidden = true;
    $('brand').textContent = 'Estudio de entrenamiento';
    showStudioLogo();
    document.documentElement.style.removeProperty('--brand');
    status(ownerSetupRequested() ? 'Si eres el titular, activa el estudio. Si eres alumno, introduce tu invitación.' : 'Tu cuenta aún no pertenece a un estudio. Introduce tu invitación.');
    return;
  }
  const id = availableStudios.has(preferred) ? preferred : availableStudios.keys().next().value;
  selection.value = id;
  await renderStudio(id);
}
async function acceptInvite(token) {
  const value = boundedText(token, 16, 200);
  const record = scalar(controlledError(await db.rpc('hari_accept_invite',{p_token:value})));
  pendingInvite = '';
  $('accept-invite').reset();
  await loadMembership(record?.studio_id);
  status('Invitación aceptada.');
}

async function beginAuthenticated() {
  const authData = controlledError(await db.auth.getUser());
  currentUser = authData?.user;
  if (!uuid(currentUser?.id)) throw new Error('No se ha podido verificar tu cuenta.');
  $('authentication').hidden = true;
  $('membership').hidden = false;
  $('logout').hidden = false;
  if (pendingInvite) {
    $('accept-invite').elements.invite.value = pendingInvite;
  }
  await loadMembership();
}
async function boot() {
  const invite = new URLSearchParams(location.hash.slice(1)).get('invite') ?? '';
  if (invite.length <= 200) pendingInvite = invite;
  if (invite) history.replaceState(null,'',location.pathname);
  if (!validConfig(config)) { $('unavailable').hidden = false; return; }
  try {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm');
    let storage;
    try {
      sessionStorage.setItem('hari-session-check','1');
      sessionStorage.removeItem('hari-session-check');
      storage = sessionStorage;
    } catch { /* el modo sin persistencia no escribe en almacenamiento local */ }
    db = createClient(config.url,config.publishableKey,{auth:{storage,persistSession:!!storage,storageKey:'hari-auth-v2',detectSessionInUrl:false,autoRefreshToken:true}});
  } catch { $('unavailable').hidden = false; return; }
  $('authentication').hidden = false;
  if (ownerSetupRequested()) {
    $('owner-setup').hidden = false;
    $('owner-setup').open = true;
    $('owner-claim').hidden = false;
  }
  attachForm($('owner-signup'),async ({email,password}, form) => {
    if (!ownerSetupRequested()) return;
    form.elements.password.value = '';
    const data = controlledError(await db.auth.signUp({email:clean(email),password:String(password),options:{emailRedirectTo:location.origin+location.pathname}}));
    if (data?.session) await beginAuthenticated();
    else status('Si recibes el correo de confirmación, ábrelo y vuelve a este enlace para entrar.');
  });
  $('owner-claim').addEventListener('click',()=> { void busy($('owner-claim'),async ()=>{
    if (!ownerSetupRequested() || !currentUser) return;
    const ok = controlledError(await db.rpc('hari_claim_owner'));
    if (ok !== true) throw new Error('No se pudo activar el estudio. Comprueba que has confirmado el correo titular autorizado.');
    await loadMembership();
    status('Acceso de entrenador activo.');
  });});
  if (pendingInvite) {
    $('create-account').open = true;
    $('signup').elements.invite.value = pendingInvite;
  }
  attachForm($('signin'),async ({email,password}, form) => {
    form.elements.password.value = '';
    const auth = await db.auth.signInWithPassword({email:clean(email),password:String(password)});
    if (auth.error) throw new Error('No se pudo iniciar sesión. Revisa el correo y la contraseña.');
    status('');
    await beginAuthenticated();
  });
  attachForm($('signup'), async ({invite,email,password},f) => {
    pendingInvite = boundedText(invite,16,200);
    f.elements.password.value = '';
    const data = controlledError(await db.auth.signUp({email:clean(email),password:String(password),options:{emailRedirectTo:location.origin+location.pathname}}));
    if (data?.session) await beginAuthenticated();
    else status('Si se requiere confirmación, revisa tu correo. Después entra y acepta tu invitación.');
  });
  attachForm($('accept-invite'),({invite}) => acceptInvite(invite));
  $('studio-selection').addEventListener('change', event => { void renderStudio(event.target.value).catch(error=>status(error.message,true)); });
  $('logout').addEventListener('click', () => { void busy($('logout'),async () => {
    controlledError(await db.auth.signOut({scope:'local'}));
    currentUser = undefined;
    activeStudio = undefined;
    pendingInvite = '';
    ++requestNumber;
    $('workspace').replaceChildren();
    $('workspace').hidden = true;
    $('membership').hidden = true;
    $('logout').hidden = true;
    $('authentication').hidden = false;
    $('brand').textContent = 'Estudio de entrenamiento';
    showStudioLogo();
    document.documentElement.style.removeProperty('--brand');
    $('signin').reset();
    $('signup').reset();
    $('accept-invite').reset();
    status('Sesión cerrada.');
  }); });
  const session = await db.auth.getSession();
  if (session?.data?.session) await beginAuthenticated();
}

async function renderStudio(studioId) {
  const studio = availableStudios.get(studioId);
  if (!studio) return;
  activeStudio = studioId;
  const request = ++requestNumber;
  const box = $('workspace');
  box.hidden = false;
  box.replaceChildren(el('p','Cargando estudio…','card'));
  $('brand').textContent = studio.name;
  showStudioLogo(studio.logo_url, studio.name);
  document.documentElement.style.setProperty('--brand',/^#[0-9a-f]{6}$/i.test(studio.color) ? studio.color : '#a8112b');
  const trainer = studio.role === 'trainer';
  const date = new Date(Date.now() - 7*86400000).toISOString();
  const select = (name, columns = '*') => db.from(name).select(columns).eq('studio_id',studioId);
  const scope = query => trainer ? query : query.eq('user_id',currentUser.id);
  try {
    const data = await Promise.all([
      select('hari_sessions','id,title,starts_at,capacity,kind,duration_minutes,cancelled_at').gte('starts_at',date).order('starts_at',{ascending:true}).limit(75),
      scope(select('hari_bookings','id,session_id,user_id,status')).limit(300),
      scope(select('hari_passes','id,user_id,total_sessions,remaining_sessions,expires_at')).limit(150),
      select('hari_templates','id,title,exercises').limit(100),
      scope(select('hari_assignments','id,user_id,template_id')).limit(150),
      scope(select('hari_workout_logs','id,user_id,assignment_id,sets,week_note,created_at')).order('created_at',{ascending:false}).limit(30),
      select('hari_notices','id,user_id,message,created_at,read_at').eq('user_id',currentUser.id).order('created_at',{ascending:false}).limit(25),
      trainer ? select('hari_members','user_id,display_name,role').eq('role','client').limit(100) : Promise.resolve({data:[]})
    ]);
    if (request !== requestNumber) return;
    const [sessions,bookings,passes,templates,assignments,logs,notices,clients] = data.map(result => controlledError(result) ?? []);
    const model = {studio, sessions, bookings, passes, templates, assignments, logs, notices, clients};
    box.replaceChildren(...(trainer ? trainerView(model) : clientView(model)));
  } catch (error) {
    if (request !== requestNumber) return;
    const fallback = card('No se pudo cargar el estudio','Tu sesión no se ha perdido. Puedes reintentar sin volver a iniciar sesión.');
    fallback.append(button('Reintentar',()=>renderStudio(studioId)));
    box.replaceChildren(fallback);
    status('El estudio no está disponible ahora.',true);
  }
}

function trainerView({studio,sessions,bookings,passes,templates,assignments,logs,clients}) {
  const memberName = id => clients.find(client => client.user_id === id)?.display_name || 'Alumno';
  const clientsOptions = optionsOf(clients,'user_id',client=>client.display_name||'Alumno');
  const trainerCards = el('div','','grid');
  const brand = card('Identidad del estudio','El nombre, color y logo serán visibles para los miembros del estudio. Usa un enlace público a una imagen, sin datos ni claves privadas.');
  brand.append(form([['name','Nombre', {...textInput(80),value:studio.name}],['color','Color de marca',{type:'color',value:/^#[0-9a-f]{6}$/i.test(studio.color)?studio.color:'#a8112b'}],
    ['logo','Enlace HTTPS al logo (opcional)',{type:'url',maxlength:500,value:publicLogoUrl(studio.logo_url)||'',placeholder:'https://tudominio.com/logo.png'}]],'Guardar identidad',data => {
    const logoUrl = publicLogoUrl(data.logo);
    if (clean(data.logo) && !logoUrl) throw new Error('El enlace al logo debe ser público y usar HTTPS. No uses direcciones IP, puertos especiales ni enlaces con claves o parámetros.');
    const patch = {name:boundedText(data.name,2,80),color:data.color,logo_url:logoUrl};
    if (!/^#[a-f0-9]{6}$/i.test(patch.color)) throw new Error('Selecciona un color válido.');
    return (async () => {
      controlledError(await db.from('hari_studios').update(patch).eq('id',studio.id));
      await loadMembership(studio.id);
      status('Identidad actualizada.');
    })();
  }));
  const invite = card('Invitar a un alumno','Comparte cada código por un canal privado. Tiene caducidad y solo se puede utilizar una vez.');
  const inviteOutput = el('div');
  invite.append(button('Generar invitación',async () => {
    const data = scalar(controlledError(await db.rpc('hari_create_invite',{p_studio_id:studio.id})));
    const token = boundedText(data?.token,16,200);
    const url = new URL(location.pathname,location.origin);
    url.hash = new URLSearchParams({invite:token}).toString();
    const privateLink = el('a','Abrir enlace privado','button secondary');
    privateLink.href = url.href;
    privateLink.target = '_blank';
    privateLink.rel = 'noopener noreferrer';
    const copy = button('Copiar enlace', async ()=>{
      if (!navigator.clipboard) throw new Error('No se pudo copiar. Selecciona el código manualmente.');
      await navigator.clipboard.writeText(url.href);
      status('Enlace privado copiado.');
    });
    inviteOutput.replaceChildren(el('p','Caduca: '+when(data.expires_at)),el('p',token,'record'),privateLink,copy);
  }),inviteOutput);
  trainerCards.append(brand,invite);

  const calendar = card('Agenda de sesiones','Fechas y horas de Canarias. Una sesión individual tiene una plaza.');
  const sessionFields = initial => {
    const localParts = initial?.starts_at ? Object.fromEntries(partsFormat.formatToParts(new Date(initial.starts_at)).map(({type,value})=>[type,value])) : {};
    const localTime = initial?.starts_at ? localParts.year+'-'+localParts.month+'-'+localParts.day+'T'+localParts.hour+':'+localParts.minute : '';
    return [
      ['title','Título',{...textInput(),value:initial?.title||''}],['starts','Inicio en Canarias',{type:'datetime-local',required:true,value:localTime}],
      ['kind','Tipo',{required:true,options:initial?.kind==='individual'?[['individual','Individual'],['group','Grupal']]:[['group','Grupal'],['individual','Individual']]}],
      ['capacity','Aforo de grupo',{...quantity(100),value:initial?.capacity??1}],
      ['duration','Duración en minutos',{...quantity(480,5),value:initial?.duration_minutes??60}]
    ];
  };
  const sessionPayload = fields => {
    const starts = canaryLocalToUTC(fields.starts);
    if(Date.parse(starts)<=Date.now()) throw new Error('Elige una fecha futura.');
    return {title:boundedText(fields.title,2,80),starts_at:starts,kind:fields.kind,
      capacity:fields.kind==='individual'?1:boundedNumber(fields.capacity,1,100),duration_minutes:boundedNumber(fields.duration,5,480)};
  };
  calendar.append(form(sessionFields(),'Crear sesión',fields=>mutate(()=>db.from('hari_sessions').insert({studio_id:studio.id,...sessionPayload(fields)}),'Sesión creada.',studio.id)));
  list(calendar,sessions,session=>{
    const seat = bookings.filter(entry=>entry.session_id===session.id);
    const node = record(session.title,when(session.starts_at)+' · '+(session.kind==='individual'?'Individual':'Grupal')+' · '+(session.cancelled_at?'Cancelada':session.capacity+' plazas'));
    const controls = el('div','','actions');
    if (!session.cancelled_at) controls.append(button('Añadir al calendario',()=>exportCalendar(session)),whatsappLink(session));
    if (!session.cancelled_at && Date.parse(session.starts_at)>Date.now()) controls.append(button('Cancelar sesión',()=>{
      if (!window.confirm('Se cancelará la sesión y se avisará en la aplicación a los alumnos apuntados. ¿Continuar?')) return;
      return mutate(()=>db.rpc('hari_cancel_session',{p_session_id:session.id}),'Sesión cancelada.',studio.id);
    }));
    node.append(controls);
    if (!session.cancelled_at&&Date.parse(session.starts_at)>Date.now()) {
      const editor=el('details');
      editor.append(el('summary','Editar sesión'),form(sessionFields(session),'Guardar cambios',fields=>{
        const values = sessionPayload(fields);
        if (Date.parse(values.starts_at)!==Date.parse(session.starts_at)||values.duration_minutes!==session.duration_minutes) {
          throw new Error('Para cambiar el horario, cancela esta sesión y crea una nueva. Así se notifica a quienes se hayan apuntado.');
        }
        return mutate(()=>db.from('hari_sessions').update(values).eq('id',session.id).eq('studio_id',studio.id),
          'Sesión actualizada.',studio.id);
      }));
      node.append(editor);
    }
    if (seat.length) {
      const roster = el('details');roster.append(el('summary',`Lista de reservas (${seat.length})`));
      for (const booking of seat) {
        const item = el('div','','actions');
        item.append(el('span',memberName(booking.user_id)+' · '+(statusNames[booking.status]||booking.status)));
        if (booking.status==='confirmed'&&!session.cancelled_at&&Date.parse(session.starts_at)<=Date.now()) {
          item.append(button('Registrar asistencia',()=>mutate(()=>db.rpc('hari_attend',{p_booking_id:booking.id}),
            data=>data?.pass_consumed ? 'Asistencia registrada. Saldo del bono: '+data.remaining_sessions+'.' : 'Asistencia registrada sin descontar un bono.',studio.id)));
        }
        roster.append(item);
      }
      node.append(roster);
    }
    return node;
  });

  const passPanel=card('Bonos manuales','La asistencia descuenta una sesión del bono activo si corresponde. Aquí no se cobran pagos.');
  if (clients.length) passPanel.append(form([
    ['student','Alumno',{required:true,options:clientsOptions}],['sessions','Número de sesiones',quantity(100)],['expires','Caducidad en Canarias',{type:'datetime-local'}]
  ],'Crear bono',fields=>mutate(()=>{const sessions=boundedNumber(fields.sessions,1,100);return db.from('hari_passes')
    .insert({studio_id:studio.id,user_id:fields.student,total_sessions:sessions,remaining_sessions:sessions,expires_at:fields.expires?canaryLocalToUTC(fields.expires):null});},
    'Bono creado.',studio.id)));
  else passPanel.append(el('p','Invita a un alumno antes de asignar bonos.','muted'));
  list(passPanel,passes,pass=>record(memberName(pass.user_id),pass.remaining_sessions+' / '+pass.total_sessions+' sesiones · '+(pass.expires_at?'Caduca: '+when(pass.expires_at):'Sin caducidad')));

  const routine=card('Rutinas reutilizables','Define los ejercicios y asigna la rutina a uno o más alumnos.');
  routine.append(form([
    ['title','Nombre de rutina',textInput()],['exercises','Un ejercicio por línea',{type:'textarea',maxlength:1800,required:true,placeholder:'Sentadilla\nRemo'}]
  ],'Guardar plantilla',fields=>mutate(()=>{
    const names=String(fields.exercises).split(/\r?\n/).map(clean).filter(Boolean);
    if(!names.length||names.length>30||names.some(name=>name.length>60)) throw new Error('Usa de 1 a 30 ejercicios de hasta 60 caracteres.');
    return db.from('hari_templates').insert({studio_id:studio.id,title:boundedText(fields.title,2,80),exercises:names.map(name=>({name}))});
  },'Plantilla guardada.',studio.id)));
  list(routine,templates,template=>record(template.title,exerciseNames(template.exercises).join(' · ')));
  if(clients.length&&templates.length) routine.append(form([
    ['student','Alumno',{required:true,options:clientsOptions}],['template','Rutina',{required:true,options:optionsOf(templates,'id',item=>item.title)}]
  ],'Asignar rutina',fields=>mutate(()=>db.from('hari_assignments').insert({studio_id:studio.id,user_id:fields.student,template_id:fields.template}),'Rutina asignada.',studio.id)));
  list(routine,assignments,assignment=>record(memberName(assignment.user_id),(templates.find(t=>t.id===assignment.template_id)?.title||'Rutina asignada')));
  const followup=card('Seguimiento reciente','Series registradas y notas breves de entrenamiento; no es una ficha clínica.');
  list(followup,logs,log=>record(memberName(log.user_id)+' · '+when(log.created_at),summarizeLog(log)));
  return [trainerCards,calendar,passPanel,routine,followup];
}

function exerciseNames(data) {
  return Array.isArray(data) ? data.map(item => clean(typeof item === 'string' ? item : item?.name)).filter(Boolean).slice(0,30) : [];
}
function summarizeLog(log) {
  const values = Array.isArray(log.sets) ? log.sets.flatMap(item =>
    item?.exercise && Number.isInteger(item.sets) && Number.isInteger(item.reps)
      ? [item.exercise + ': ' + item.sets + ' × ' + item.reps + (Number.isFinite(item.kg) ? ' (' + item.kg + ' kg)' : '')] : []
  ) : [];
  return [...values,clean(log.week_note)].filter(Boolean).join(' · ') || 'Entrada registrada';
}
function clientView({studio,sessions,bookings,passes,templates,assignments,logs,notices}) {
  const schedule = card('Agenda del estudio','Las horas se muestran en horario de Canarias. Cuando no queden plazas puedes apuntarte a la lista de espera.');
  list(schedule,sessions.filter(s=>!s.cancelled_at&&Date.parse(s.starts_at)>Date.now()),session=>{
    const booking = bookings.find(b=>b.session_id===session.id&&b.status!=='cancelled');
    const sessionRow = record(session.title,when(session.starts_at)+' · '+(session.kind==='group'?'Grupal':'Individual')+
      (session.duration_minutes?' · '+session.duration_minutes+' min':'') + (booking?' · '+(statusNames[booking.status]||'Reservada'):''));
    const controls = el('div','','actions');
    if (!booking) controls.append(button('Apuntarme',()=>mutate(()=>db.rpc('hari_book',{p_session_id:session.id}),data=>
      data?.status==='waitlisted'?'Añadido a la lista de espera.':'Reserva confirmada.',studio.id)));
    if (['confirmed','waitlisted'].includes(booking?.status)) {
      controls.append(button(booking.status==='waitlisted'?'Salir de la lista de espera':'Cancelar mi reserva',()=>{
        if(!window.confirm('¿Quieres cancelar tu inscripción?')) return;
        return mutate(()=>db.rpc('hari_cancel',{p_booking_id:booking.id}),'Inscripción cancelada.',studio.id);
      }));
    }
    if (booking?.status==='confirmed') controls.append(button('Añadir al calendario',()=>exportCalendar(session)));
    sessionRow.append(controls);
    return sessionRow;
  });
  const calendarHistory = card('Actividad de reservas','Últimas sesiones disponibles en este estudio.');
  list(calendarHistory,sessions.flatMap(s=>bookings.filter(b=>b.session_id===s.id&&
    (s.cancelled_at||Date.parse(s.starts_at)<=Date.now()||b.status==='cancelled')).map(b=>({s,b}))),({s,b})=>
    record(s.title,when(s.starts_at)+' · '+(statusNames[b.status]||'Reservada')));
  schedule.append(calendarHistory);
  const noticePanel = card('Avisos','Aquí verás las promociones de lista de espera y otros cambios.');
  list(noticePanel,notices,notice=>{
    const item = record(notice.message,when(notice.created_at)+(notice.read_at?' · Leído':' · Nuevo'));
    if (!notice.read_at) item.append(button('Marcar como leído',()=>mutate(()=>db.rpc('hari_read_notice',{p_notice_id:notice.id}),'Aviso marcado como leído.',studio.id)));
    return item;
  });
  const passPanel=card('Mis bonos','Consulta el saldo de sesiones. La asistencia la registra tu entrenador.');
  list(passPanel,passes,pass=>record(pass.remaining_sessions+' / '+pass.total_sessions+' sesiones',pass.expires_at ? 'Caduca: '+when(pass.expires_at) : 'Sin caducidad'));
  const workout = card('Mis rutinas y seguimiento','Registra series y repeticiones, y deja tu comentario semanal. No incluyas datos de salud.');
  list(workout,assignments,assignment=>{
    const template=templates.find(t=>t.id===assignment.template_id);
    const names=exerciseNames(template?.exercises);
    const node=record(template?.title || 'Rutina asignada',names.join(' · '));
    if(names.length) {
      const exerciseOptions=[['','Selecciona…'],...names.map(name=>[name,name])];
      let draft = [];
      const draftList = el('ul','','draft');
      const draftStatus = el('p','Puedes añadir varias líneas antes de guardar.','muted');
      draftStatus.setAttribute('aria-live','polite');
      function draw() {
        draftList.replaceChildren(...draft.map((entry,index)=>{
          const row = el('li',entry.exercise+' · '+entry.sets+' × '+entry.reps+(entry.kg===undefined?'':' · '+entry.kg+' kg'));
          row.append(button('Quitar línea '+(index+1),()=>{draft.splice(index,1);draw();}));
          return row;
        }));
        draftStatus.textContent = draft.length?draft.length+' líneas sin guardar.':'Puedes añadir varias líneas antes de guardar.';
      }
      node.append(form([
        ['exercise','Ejercicio',{required:true,options:exerciseOptions}],
        ['sets','Series',quantity(100)],['reps','Repeticiones por serie',quantity(1000)],
        ['kg','Carga (kg, opcional)',{type:'number',step:'0.01',min:0,max:1000}]
      ],'Añadir línea',(entry,entryForm)=>{
        if(draft.length>=30||!names.includes(entry.exercise)) throw new Error('Elige un ejercicio válido. El máximo son 30 líneas por registro.');
        const kg=entry.kg===''?undefined:Number(entry.kg);
        if(kg!==undefined&&(!Number.isFinite(kg)||kg<0||kg>1000)) throw new Error('Revisa el peso.');
        draft.push({exercise:entry.exercise,sets:boundedNumber(entry.sets,1,100),reps:boundedNumber(entry.reps,1,1000),...(kg===undefined?{}:{kg})});
        entryForm.reset();
        draw();
      }),draftList,draftStatus);
      node.append(form([['note','Comentario semanal (opcional)',{type:'textarea',maxlength:500,placeholder:'¿Qué fue bien? ¿Qué quieres mejorar esta semana?'}]],'Guardar en mi seguimiento',fields=>{
        const note=clean(fields.note);
        if (!draft.length&&!note) throw new Error('Añade al menos un ejercicio o comentario.');
        if (note.length>500) throw new Error('El comentario puede tener hasta 500 caracteres.');
        return mutate(()=>db.from('hari_workout_logs').insert({studio_id:studio.id,user_id:currentUser.id,assignment_id:assignment.id,sets:draft,week_note:note}),'Seguimiento guardado.',studio.id);
      }));
    }
    return node;
  });
  const history=card('Mi historial de entrenamiento','Entradas más recientes.');
  list(history,logs,log=>record(when(log.created_at),summarizeLog(log)));
  const weekly=card('Comentario semanal','Comparte algo que funcionó y un objetivo para la próxima semana, aunque todavía no tengas una rutina.');
  weekly.append(form([['note','Comentario de entrenamiento',{type:'textarea',maxlength:500,required:true}]],'Guardar comentario',fields=>
    mutate(()=>db.from('hari_workout_logs').insert({studio_id:studio.id,user_id:currentUser.id,assignment_id:null,sets:[],week_note:boundedText(fields.note,1,500)}),
      'Comentario guardado.',studio.id)));
  return [schedule,noticePanel,passPanel,workout,weekly,history];
}

if (typeof document !== 'undefined') void boot().catch(()=>{
  status('No se pudo verificar la cuenta o cargar el portal. Recarga la página para volver a intentar.',true);
});
