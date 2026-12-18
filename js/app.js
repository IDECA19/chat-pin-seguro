/**
 * js/app.js
 * Orquestador principal: UI, navegación, mensajes, contactos, inicialización e integraciones.
 * Arquitectura modular final corregida con el comportamiento íntegro original.
 */

var SUPABASE_URL = 'https://dksmoteiidjpymextrgj.supabase.co';
var SUPABASE_ANON_KEY = 'sb_publishable_HuXshjcD1Je934lVgBcJtw_5kFSuGzE';
var DEBUG = false;

var miPIN = '';
var contactoActual = '';
var mensajesNoLeidos = {};
var tabActual = 'chats';

var prefs = { autoEliminarDias: 0, rotacionClavesDias: 0, forwardSecrecy: false, soloContactos: false };
var prefsNotificaciones = { nativas: true, visuales: true, sonido: true, vibracion: true, mostrarContenido: true };

// ============================================
// COMPONENTES DE INTERFAZ GRÁFICA (UI MODAL)
// ============================================
function customAlert(texto, icono) {
  return new Promise(function(resolve) {
    var modal = document.getElementById('customAlert');
    var txt = document.getElementById('customAlertText');
    var btn = document.getElementById('customAlertBtn');
    if (!modal || !txt || !btn) { alert(texto); resolve(); return; }
    txt.innerText = (icono ? icono + " " : "") + texto;
    modal.classList.add('active');
    var newBtn = btn.cloneNode(true);
    btn.parentNode.replaceChild(newBtn, btn);
    newBtn.addEventListener('click', function() { modal.classList.remove('active'); resolve(); });
  });
}

function customConfirm(texto, icono) {
  return new Promise(function(resolve) {
    var modal = document.getElementById('customConfirm');
    var txt = document.getElementById('customConfirmText');
    var btnOk = document.getElementById('customConfirmBtnOk');
    var btnCancel = document.getElementById('customConfirmBtnCancel');
    if (!modal || !txt || !btnOk || !btnCancel) { var r = confirm(texto); resolve(r); return; }
    txt.innerText = (icono ? icono + " " : "") + texto;
    modal.classList.add('active');
    var newOk = btnOk.cloneNode(true); btnOk.parentNode.replaceChild(newOk, btnOk);
    var newCancel = btnCancel.cloneNode(true); btnCancel.parentNode.replaceChild(newCancel, btnCancel);
    newOk.addEventListener('click', function() { modal.classList.remove('active'); resolve(true); });
    newCancel.addEventListener('click', function() { modal.classList.remove('active'); resolve(false); });
  });
}

function customPrompt(titulo, texto, placeholder, tipo) {
  return new Promise(function(resolve) {
    var modal = document.getElementById('customPrompt');
    var txt = document.getElementById('customPromptText');
    var input = document.getElementById('customPromptInput');
    var btnOk = document.getElementById('customPromptBtnOk');
    var btnCancel = document.getElementById('customPromptBtnCancel');
    if (!modal || !txt || !input || !btnOk || !btnCancel) { var r = prompt(texto); resolve(r); return; }
    txt.innerText = titulo + "\n" + texto; input.placeholder = placeholder || ''; input.type = tipo || 'text'; input.value = '';
    modal.classList.add('active'); input.focus();
    var newOk = btnOk.cloneNode(true); btnOk.parentNode.replaceChild(newOk, btnOk);
    var newCancel = btnCancel.cloneNode(true); btnCancel.parentNode.replaceChild(newCancel, btnCancel);
    newOk.addEventListener('click', function() { modal.classList.remove('active'); resolve(input.value); });
    newCancel.addEventListener('click', function() { modal.classList.remove('active'); resolve(null); });
  });
}

function mostrarModalAgregar() { var modal = document.getElementById('modalAgregarContacto'); if (modal) modal.classList.add('active'); }
function cerrarModalAgregar() { var modal = document.getElementById('modalAgregarContacto'); if (modal) modal.classList.remove('active'); }

function abrirChat(pin) {
  if (esPINBloqueado(pin)) { if (typeof customAlert === 'function') customAlert('🚫 PIN bloqueado: ' + pin); return; }
  contactoActual = pin;
  if (mensajesNoLeidos[pin]) { mensajesNoLeidos[pin] = 0; actualizarBadgeChats(); }
  var panel = document.getElementById('panelDerechoPrincipal'); if (panel) panel.classList.add('active');
  var nombre = document.getElementById('chatHeaderNombre'); if (nombre) nombre.innerText = obtenerNombreContacto(pin);
  var avatar = document.getElementById('chatHeaderAvatar'); if (avatar) avatar.innerText = (obtenerNombreContacto(pin) || pin).charAt(0).toUpperCase();
  var estado = document.getElementById('chatHeaderEstado'); if (estado) estado.innerText = 'conectado';
  cargarHistorial(pin);
}
function cerrarChat() { contactoActual = ''; var panel = document.getElementById('panelDerechoPrincipal'); if (panel) panel.classList.remove('active'); }

function cambiarTab(tab) {
  tabActual = tab;
  document.querySelectorAll('.tab').forEach(function(el) { el.classList.remove('active'); });
  var tabActivo = document.getElementById('tab' + tab.charAt(0).toUpperCase() + tab.slice(1)); if (tabActivo) tabActivo.classList.add('active');
  var vChats = document.getElementById('vistaChats'), vContactos = document.getElementById('vistaContactos'), vAjustes = document.getElementById('vistaAjustes');
  if (vChats) vChats.classList.add('hidden'); if (vContactos) vContactos.classList.add('hidden'); if (vAjustes) vAjustes.classList.add('hidden');
  if (tab === 'chats' && vChats) { vChats.classList.remove('hidden'); renderizarListaChats(); }
  if (tab === 'contactos' && vContactos) { vContactos.classList.remove('hidden'); renderizarContactos(); }
  if (tab === 'ajustes' && vAjustes) vAjustes.classList.remove('hidden');
}

// ============================================
// UTILIDADES
// ============================================
function escapeHTML(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ============================================
// GESTIÓN Y RENDERIZADO DE CONVERSACIONES
// ============================================
function renderizarListaChats() {
  var cont = document.getElementById('contenedorChats'); var vacio = document.getElementById('chatsVacio'); if (!cont) return;
  cont.innerHTML = ''; var totalChats = 0;
  for (var i = 0; i < localStorage.length; i++) {
    var k = localStorage.key(i); if (!k || !k.startsWith('contacto_')) continue;
    var pinTemp = k.split('_')[1];
    if (esPINBloqueado(pinTemp)) continue;
    totalChats++;
    var pin = pinTemp, alias = obtenerNombreContacto(pin), ultimoMsg = localStorage.getItem('last_msg_' + pin) || 'Sin mensajes', noLeidos = mensajesNoLeidos[pin] || 0;
    var aliasSeguro = escapeHTML(alias);
    var pinSeguro = escapeHTML(pin);
    var ultimoSeguro = escapeHTML(ultimoMsg);
    var inicial = escapeHTML((alias || pin || '?').charAt(0).toUpperCase());
    var div = document.createElement('div'); div.className = 'chat-item';
    div.innerHTML = '<div class="chat-avatar">' + inicial + '</div><div class="chat-info"><div class="chat-nombre">' + aliasSeguro + ' <span style="font-size:10px;color:#8696a0;">(' + pinSeguro + ')</span></div><div class="chat-ultimo">' + ultimoSeguro + '</div></div>' + (noLeidos > 0 ? '<div class="badge-no-leido" style="background:#00a884;color:#fff;border-radius:50%;padding:2px 7px;font-size:12px;margin-left:auto;">' + Number(noLeidos) + '</div>' : '');
    div.addEventListener('click', (function(p) { return function() { abrirChat(p); }; })(pin)); cont.appendChild(div);
  }
  if (vacio) vacio.style.display = totalChats === 0 ? 'block' : 'none';
}

function renderizarContactos() {
  var cont = document.getElementById('contenedorContactos'); if (!cont) return; cont.innerHTML = '';
  for (var i = 0; i < localStorage.length; i++) {
    var k = localStorage.key(i); if (!k || !k.startsWith('contacto_')) continue;
    var pinTemp2 = k.split('_')[1];
    if (esPINBloqueado(pinTemp2)) continue;
    try {
      var obj = JSON.parse(localStorage.getItem(k));
      if (!obj || !obj.pin) continue;
      var aliasSeguroC = escapeHTML(obj.alias || obj.pin);
      var pinSeguroC = escapeHTML(obj.pin);
      var inicialC = escapeHTML((obj.alias ? obj.alias.charAt(0) : obj.pin.charAt(0)).toUpperCase());
      var div = document.createElement('div'); div.className = 'chat-item'; div.style.position = 'relative'; div.style.display = 'flex'; div.style.alignItems = 'center';
      div.innerHTML = '<div class="chat-avatar" style="background:#075e54; flex-shrink: 0;">' + inicialC + '</div><div class="chat-info" style="flex-grow: 1; margin-left: 10px; padding-right: 80px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;"><div class="chat-nombre" style="font-weight: bold;">' + aliasSeguroC + '</div><div class="chat-ultimo" style="font-family: monospace; color:#8696a0; font-size: 12px;">PIN: ' + pinSeguroC + '</div></div><div style="position: absolute; right: 12px; display: flex; gap: 10px; align-items: center; justify-content: center;"><button style="background:none; border:none; color:#00a884; font-size:16px; cursor:pointer; padding: 4px;" id="edit_'+pinSeguroC+'">✏️</button><button style="background:none; border:none; color:#ef4444; font-size:18px; cursor:pointer; padding: 4px;" id="del_'+pinSeguroC+'">✕</button></div>';
      div.querySelector('#edit_' + obj.pin).addEventListener('click', (function(p, currentAlias) { return async function(e) { e.stopPropagation(); var nuevoAlias = await customPrompt('👤 Identificación', 'Cambia el alias para (' + p + '):', currentAlias); if (nuevoAlias !== null) { guardarContactoLocal(p, nuevoAlias.trim()); renderizarContactos(); renderizarListaChats(); } }; })(obj.pin, obj.alias || ""));
      div.querySelector('#del_' + obj.pin).addEventListener('click', (function(p) { return async function(e) { e.stopPropagation(); var conf = await customConfirm('¿Eliminar al contacto ' + p + '?'); if (conf) { localStorage.removeItem('contacto_' + p); localStorage.removeItem('last_msg_' + p); localStorage.removeItem('clave_pub_' + p); renderizarContactos(); renderizarListaChats(); } }; })(obj.pin));
      div.addEventListener('click', (function(p) { return function() { abrirChat(p); }; })(obj.pin)); cont.appendChild(div);
    } catch (e) { continue; }
  }
}

function obtenerNombreContacto(pin) { var data = localStorage.getItem('contacto_' + pin); if (!data) return pin; try { return JSON.parse(data).alias || pin; } catch (e) { return pin; } }
function guardarContactoLocal(pin, alias) { localStorage.setItem('contacto_' + pin, JSON.stringify({ pin: pin, alias: alias || '' })); }

async function agregarContacto() {
  var inputPin = document.getElementById('nuevoContactoPin'); if (!inputPin) return; var pin = inputPin.value.trim().toUpperCase();
  if (!window.validarPIN || !window.validarPIN(pin)) { customAlert('El PIN debe tener 8 caracteres hexadecimales.'); return; }
  if (esPINBloqueado(pin)) { customAlert('🚫 Este PIN está bloqueado.'); return; }
  if (prefs.soloContactos && !localStorage.getItem('contacto_' + pin)) { customAlert('Modo Privado: solo se pueden agregar contactos ya guardados.'); return; }
  if (pin === miPIN) { customAlert('No puedes agregarte a ti mismo.'); return; }
  var alias = await customPrompt('👤 Nueva Identificación', 'Asigna un nombre o alias:', ''); if (alias === null) return;
  guardarContactoLocal(pin, alias.trim());
  if (typeof SupabaseUsuarios !== 'undefined') {
    try { var u = await SupabaseUsuarios.obtenerUsuario(pin); if (u && u.clave_publica) localStorage.setItem('clave_pub_' + pin, u.clave_publica); } catch (e) { console.error(e); }
  }
  renderizarListaChats(); renderizarContactos(); inputPin.value = ''; cerrarModalAgregar();
}

async function asegurarLlavesYRegistro() {
  if (!miPIN) return;
  var priv = localStorage.getItem("clave_privada_" + miPIN); var pub = localStorage.getItem("clave_pub_propia_" + miPIN);
  if (!priv || !pub) {
    try {
      var kp = await window.crypto.subtle.generateKey({ name: "RSA-OAEP", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["encrypt", "decrypt"]);
      var exportedPub = await window.crypto.subtle.exportKey("spki", kp.publicKey), exportedPriv = await window.crypto.subtle.exportKey("pkcs8", kp.privateKey);
      function bufToPem(buf, isPriv) { var b64 = btoa(String.fromCharCode.apply(null, new Uint8Array(buf))); return (isPriv ? "-----BEGIN PRIVATE KEY-----\n" : "-----BEGIN PUBLIC KEY-----\n") + b64 + (isPriv ? "\n-----END PRIVATE KEY-----" : "\n-----END PUBLIC KEY-----"); }
      pub = bufToPem(exportedPub, false); localStorage.setItem("clave_privada_" + miPIN, bufToPem(exportedPriv, true)); localStorage.setItem("clave_pub_propia_" + miPIN, pub);
    } catch(err) { console.error(err); return; }
  }
  if (typeof clienteSupabase !== 'undefined' && clienteSupabase) {
    try { await clienteSupabase.from('usuarios').upsert([{ pin: miPIN, clave_publica: pub }]); } catch(err) { console.error(err); }
  }
}

// ============================================
// RECUPERACIÓN DE UTILIDADES COMPLETAS
// ============================================
async function derivarClaveBackup(password, salt) {
  var enc = new TextEncoder();
  var baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt, iterations: 250000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function cifrarBackupConPassword(obj, password) {
  var salt = crypto.getRandomValues(new Uint8Array(16));
  var iv = crypto.getRandomValues(new Uint8Array(12));
  var key = await derivarClaveBackup(password, salt);
  var data = new TextEncoder().encode(JSON.stringify(obj));
  var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, data);
  return {
    formato: 'kerix-backup-v1',
    kdf: 'PBKDF2-SHA256',
    iteraciones: 250000,
    salt: arrayBufferToBase64(salt.buffer),
    iv: arrayBufferToBase64(iv.buffer),
    ciphertext: arrayBufferToBase64(ct)
  };
}

async function exportarConfiguracion() {
  try {
    var password = await customPrompt('📦 Backup Seguro', 'Establece una contraseña para cifrar el respaldo (mínimo 8 caracteres):', '', 'password');
    if (password === null) return;
    if (!password || password.length < 8) { await customAlert('❌ La contraseña debe tener al menos 8 caracteres.'); return; }

    var backupObj = { miPIN: miPIN, timestamp: Date.now(), contactos: {}, claves: {} };
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i); if (!k) continue;
      // Exportar solo contactos y llaves propias. No exportar previews de mensajes (pueden contener texto sensible legado).
      if (k.startsWith('contacto_')) backupObj.contactos[k] = localStorage.getItem(k);
      if (k === 'clave_privada_' + miPIN || k === 'clave_pub_propia_' + miPIN) backupObj.claves[k] = localStorage.getItem(k);
    }

    var cifrado = await cifrarBackupConPassword(backupObj, password);
    var blob = new Blob([JSON.stringify(cifrado, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'backup_kerix_' + (miPIN || 'cuenta') + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    await customAlert('✅ Respaldo cifrado descargado correctamente.', '📦');
  } catch (err) {
    console.error(err);
    await customAlert('❌ No se pudo generar el respaldo.');
  }
}

async function limpiarChatActual() {
  if (!contactoActual) return;
  var conf = await customConfirm('¿Vaciar por completo esta conversación en la nube?');
  if (!conf) return;

  var borradoRemoto = false;
  if (typeof clienteSupabase !== 'undefined' && clienteSupabase) {
    try {
      var r1 = await clienteSupabase.from('mensajes').delete()
        .eq('pin_remitente', miPIN).eq('pin_destinatario', contactoActual).select('id');
      var r2 = await clienteSupabase.from('mensajes').delete()
        .eq('pin_remitente', contactoActual).eq('pin_destinatario', miPIN).select('id');
      if (r1.error) throw r1.error;
      if (r2.error) throw r2.error;
      borradoRemoto = true;
      var n = ((r1.data && r1.data.length) || 0) + ((r2.data && r2.data.length) || 0);
      console.log('Mensajes borrados en servidor:', n);
    } catch (e) {
      console.error('Error borrando historial remoto:', e);
      borradoRemoto = false;
    }
  }

  localStorage.removeItem('last_msg_' + contactoActual);
  var zona = document.getElementById('zonaMensajes');
  if (zona) zona.innerHTML = '';
  renderizarListaChats();
  if (borradoRemoto) {
    await customAlert('🧹 Conversación vaciada.');
  } else {
    await customAlert('⚠️ Se limpió la vista local, pero no se pudo borrar en el servidor (revisa conexión o políticas RLS de DELETE en Supabase).');
  }
}

async function eliminarMensajeIndividual(idMensaje, elementoDom) {
  if (typeof clienteSupabase === 'undefined' || !clienteSupabase) return;
  try { var { error } = await clienteSupabase.from('mensajes').delete().eq('id', idMensaje); if (!error && elementoDom) elementoDom.remove(); } catch(err) { console.error(err); }
}

async function ejecutarResetEmergencia() {
  var conf = await customConfirm('⚠️ ATENCIÓN: Se destruirán tus llaves de forma irreversible. ¿Continuar?'); if (!conf) return;
  localStorage.clear(); location.reload();
}

// ============================================
// ENVÍO, RECEPCIÓN Y RENDERING EN TIEMPO REAL
// ============================================
function appendFileMessageToUI(payload, enviado) {
  var zona = document.getElementById('zonaMensajes'); if (!zona) return;
  var m = document.createElement('div'); m.className = 'mensaje ' + (enviado ? 'mensaje-enviado' : 'mensaje-recibido');
  var meta = null;
  try { meta = JSON.parse(payload.mensaje_cifrado); } catch (e) { meta = null; }
  var nombre = (meta && meta.nombre) ? meta.nombre : 'archivo';
  var tam = (meta && meta.tamano) ? (' (' + Math.ceil(meta.tamano / 1024) + ' KB)') : '';
  var btn = document.createElement('button');
  btn.className = 'modal-btn modal-btn-secondary';
  btn.style.marginTop = '6px';
  btn.textContent = '⬇️ Descargar y descifrar';
  btn.addEventListener('click', async function() {
    btn.disabled = true; btn.textContent = 'Descifrando...';
    try { await descargarArchivoCifrado(payload); btn.textContent = '✅ Descargado'; }
    catch (e) { console.error(e); btn.disabled = false; btn.textContent = '⬇️ Reintentar'; if (typeof customAlert === 'function') customAlert('❌ No se pudo descargar/descifrar el archivo.'); }
  });
  var texto = document.createElement('div');
  texto.className = 'mensaje-texto';
  texto.textContent = '📎 ' + nombre + tam;
  var metaEl = document.createElement('div');
  metaEl.className = 'mensaje-meta';
  metaEl.textContent = (new Date()).toLocaleTimeString();
  m.appendChild(texto);
  m.appendChild(btn);
  m.appendChild(metaEl);
  zona.appendChild(m);
  zona.scrollTop = zona.scrollHeight;
}

async function descargarArchivoCifrado(payload) {
  var meta = JSON.parse(payload.mensaje_cifrado);
  if (!meta || !meta.storagePath || !meta.iv) throw new Error('Metadatos inválidos');
  var soyRemitente = payload.pin_remitente === miPIN;
  var wrapped = soyRemitente ? meta.wrappedKeyEmisor : meta.wrappedKeyReceptor;
  if (!wrapped) throw new Error('Falta llave envuelta');
  var miPriv = localStorage.getItem('clave_privada_' + miPIN);
  if (!miPriv) throw new Error('Falta clave privada');

  // Descargar blob cifrado
  var dl = await clienteSupabase.storage.from('chat-files').download(meta.storagePath);
  if (dl.error) throw dl.error;
  var encBuf = await dl.data.arrayBuffer();

  // Desenrollar AES
  function b64ToBuf(b64) { var bin = atob((b64||'').trim()); var bytes = new Uint8Array(bin.length); for (var i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i); return bytes.buffer; }
  var pemContents = miPriv.replace(/-----BEGIN PRIVATE KEY-----/, '').replace(/-----END PRIVATE KEY-----/, '').replace(/[\r\n\s]+/g, '');
  var privKey = await crypto.subtle.importKey('pkcs8', b64ToBuf(pemContents), { name: 'RSA-OAEP', hash: 'SHA-256' }, true, ['decrypt']);
  var rawAes = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, privKey, b64ToBuf(wrapped));
  var aesKey = await crypto.subtle.importKey('raw', rawAes, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
  var plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(b64ToBuf(meta.iv)) }, aesKey, encBuf);

  var blob = new Blob([plainBuf], { type: meta.mime || 'application/octet-stream' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = meta.nombre || 'archivo';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function appendMessageToUI(pinRemitente, texto, enviado, idMensaje) {
  var zona = document.getElementById('zonaMensajes'); if (!zona) return;
  var m = document.createElement('div'); m.className = 'mensaje ' + (enviado ? 'mensaje-enviado' : 'mensaje-recibido');
  if (idMensaje) {
    m.dataset.id = idMensaje; m.addEventListener('dblclick', async function() {
      var conf = await customConfirm('¿Eliminar este mensaje para todos?'); if (conf) eliminarMensajeIndividual(idMensaje, m);
    });
  }
  m.innerHTML = '<div class="mensaje-texto"></div><div class="mensaje-meta">' + (new Date()).toLocaleTimeString() + '</div>';
  m.querySelector('.mensaje-texto').innerText = texto; zona.appendChild(m); zona.scrollTop = zona.scrollHeight;
}

async function enviarMensaje() {
  var input = document.getElementById('nuevoMensaje'); if (!input) return; var texto = input.value.trim();
  if (!texto) return;
  if (!miPIN) { await customAlert('❌ No hay identidad local activa.'); return; }
  if (!contactoActual) { await customAlert('Selecciona un contacto primero.'); return; }
  var clavePubContacto = localStorage.getItem('clave_pub_' + contactoActual), clavePubPropia = localStorage.getItem('clave_pub_propia_' + miPIN);
  if (!clavePubContacto && typeof SupabaseUsuarios !== 'undefined') {
    try { var u = await SupabaseUsuarios.obtenerUsuario(contactoActual); if (u && u.clave_publica) { clavePubContacto = u.clave_publica; localStorage.setItem('clave_pub_' + contactoActual, clavePubContacto); } } catch(err) { console.error(err); }
  }
  if (!clavePubContacto || !clavePubPropia || typeof window.cifrarMensajeE2EE !== 'function') {
    await customAlert('❌ Error de Seguridad: Faltan llaves criptográficas activas.', '🛡️'); return;
  }
  try {
    // 1. Cifrar usando el modelo híbrido dual original (envoltura receptor + emisor)
    var cif = await window.cifrarMensajeE2EE(texto, clavePubContacto, clavePubPropia);
    var stringTuberiaClasico = cif.ciphertext + "|" + cif.iv + "|" + cif.wrappedKeyReceptor + "|" + cif.wrappedKeyEmisor;

    var mensajeDB = { pin_remitente: miPIN, pin_destinatario: contactoActual, mensaje_cifrado: stringTuberiaClasico, nonce: cif.iv, enviado_en: new Date().toISOString(), leido: false, tipo_mensaje: 'e2ee' };
    var data = null; if (typeof SupabaseMensajes !== 'undefined') data = await SupabaseMensajes.enviarMensajePayload(mensajeDB);
    var idCreado = (data && data[0]) ? data[0].id : "temp_" + Date.now();

    localStorage.setItem('last_msg_' + contactoActual, '🔒 Mensaje');
    appendMessageToUI(miPIN, texto, true, idCreado); input.value = ''; renderizarListaChats();
  } catch (e) { console.error(e); }
}

async function procesarMensajeEntrante(payload) {
  if (!payload) return;
  var de = payload.pin_remitente, para = payload.pin_destinatario; if (para !== miPIN) return;
  if (de && esPINBloqueado(de)) return;
  if (prefs.soloContactos && de && !localStorage.getItem('contacto_' + de)) return;

  if (payload.tipo_mensaje === 'file-e2ee') {
    localStorage.setItem('last_msg_' + de, '📎 Archivo');
    if (contactoActual === de) { appendFileMessageToUI(payload, false); }
    else { mensajesNoLeidos[de] = (mensajesNoLeidos[de] || 0) + 1; actualizarBadgeChats(); }
    if (typeof window.dispararNotificacionVisual === 'function') {
      window.dispararNotificacionVisual(de, '📎 Archivo recibido');
    }
    renderizarListaChats();
    return;
  }

  var textoClaro = '[Cifrado E2EE]';
  if (payload.tipo_mensaje === 'e2ee' && typeof window.descifrarMensajeE2EE === 'function') {
    try {
      var partes = payload.mensaje_cifrado.split('|');
      if (partes.length === 4) {
        textoClaro = await window.descifrarMensajeE2EE({ ciphertext: partes[0], iv: partes[1] }, partes[2]); // Usa wrappedKeyReceptor
      }
    } catch (e) { textoClaro = '❌ Paquete inaccesible.'; }
  } else { return; }
  localStorage.setItem('last_msg_' + de, '🔒 Mensaje');
  if (contactoActual === de) { appendMessageToUI(de, textoClaro, false, payload.id); } 
  else { mensajesNoLeidos[de] = (mensajesNoLeidos[de] || 0) + 1; actualizarBadgeChats(); }
  if (typeof window.dispararNotificacionVisual === 'function') {
    var textoNotif = (prefsNotificaciones && prefsNotificaciones.mostrarContenido === false) ? 'Nuevo mensaje' : textoClaro;
    window.dispararNotificacionVisual(de, textoNotif);
  }
  renderizarListaChats();
}

async function purgarMensajesExpirados(contactoPin) {
  if (!prefs.autoEliminarDias || !miPIN || !contactoPin) return;
  if (typeof clienteSupabase === 'undefined' || !clienteSupabase) return;
  try {
    var cutoff = new Date(Date.now() - (prefs.autoEliminarDias * 24 * 60 * 60 * 1000)).toISOString();
    await clienteSupabase
      .from('mensajes')
      .delete()
      .lt('enviado_en', cutoff)
      .or('and(pin_remitente.eq.' + miPIN + ',pin_destinatario.eq.' + contactoPin + '),and(pin_remitente.eq.' + contactoPin + ',pin_destinatario.eq.' + miPIN + ')');
  } catch (e) {
    console.warn('No se pudo purgar mensajes expirados:', e);
  }
}

async function cargarHistorial(contactoPin) {
  if (typeof SupabaseMensajes === 'undefined') return;
  if (!miPIN || !contactoPin) return;
  try {
    await purgarMensajesExpirados(contactoPin);
    var mensajes = await SupabaseMensajes.descargarHistorial(miPIN, contactoPin);
    var zona = document.getElementById('zonaMensajes'); if (zona) zona.innerHTML = '';
    for (var i = 0; i < mensajes.length; i++) {
      var m = mensajes[i], soyRemitente = (m.pin_remitente === miPIN), textoFinal = '[Cifrado]';
      if (m.tipo_mensaje === 'file-e2ee') {
        appendFileMessageToUI(m, soyRemitente);
        continue;
      }
      if (m.tipo_mensaje === 'e2ee' && typeof window.descifrarMensajeE2EE === 'function') {
        try {
          var partes = m.mensaje_cifrado.split('|');
          if (partes.length === 4) {
            // SOLUCIÓN AL CANDADO TRAS RECARGAR: Si eres el remitente, abres con la envoltura 4, si eres receptor con la envoltura 3
            var llaveAAsignar = soyRemitente ? partes[3] : partes[2];
            textoFinal = await window.descifrarMensajeE2EE({ ciphertext: partes[0], iv: partes[1] }, llaveAAsignar);
          } else { textoFinal = '🔒 [Formato legacy incompatible]'; }
        } catch(e) { textoFinal = '🔒 [Mensaje cifrado con llaves anteriores]'; }
      }
      appendMessageToUI(m.pin_remitente, textoFinal, soyRemitente, m.id);
    }
  } catch(e) { console.error(e); }
}

function generarPIN() {
  if (miPIN) return miPIN;
  var localPin = localStorage.getItem('kerix_mi_pin');
  if (localPin) {
    miPIN = localPin;
  } else {
    var caracteres = '0123456789ABCDEF', resultado = '';
    var fuenteCrypto = (window.crypto || crypto);
    var randomBytes = fuenteCrypto.getRandomValues(new Uint8Array(8));
    for (var i = 0; i < 8; i++) { resultado += caracteres[randomBytes[i] % 16]; }
    miPIN = resultado;
    localStorage.setItem('kerix_mi_pin', miPIN);
  }
  var elPin = document.getElementById('menuMiPin'); if (elPin) elPin.innerText = miPIN;
  return miPIN;
}

function abrirMenu() { var m = document.getElementById('menuLateral'), o = document.getElementById('menuOverlay'); if (m) m.classList.add('active', 'open'); if (o) o.classList.add('active', 'open'); }
function cerrarMenu() { var m = document.getElementById('menuLateral'), o = document.getElementById('menuOverlay'); if (m) m.classList.remove('active', 'open'); if (o) o.classList.remove('active', 'open'); }
function actualizarBadgeChats() { var b = document.getElementById('badgeTotalChats'), c = Object.keys(mensajesNoLeidos).reduce(function(acc, k){ return acc + (mensajesNoLeidos[k] || 0); }, 0); if (b) { b.style.display = c > 0 ? 'inline-block' : 'none'; b.innerText = String(c); } }
async function copiarPIN() { try { await navigator.clipboard.writeText(miPIN); await customAlert('✅ PIN copiado al portapapeles.'); } catch (e) { await customAlert('No se pudo copiar.'); } }

// Auto-bloqueo al pasar a segundo plano (protege en dispositivos compartidos/incautados)
document.addEventListener('visibilitychange', function() {
  if (document.hidden && miPIN && localStorage.getItem('kerix_mi_pin')) {
    // Limpiar vista sensible y mostrar bloqueo.
    var zona = document.getElementById('zonaMensajes');
    if (zona) zona.innerHTML = '';
    mostrarPantallaBloqueo();
  }
});

window.addEventListener('DOMContentLoaded', async function() {
  var pinGuardado = localStorage.getItem('kerix_mi_pin');
  if (pinGuardado) {
    miPIN = pinGuardado;
    var elPin = document.getElementById('menuMiPin');
    if (elPin) elPin.innerText = miPIN;
  } else {
    // Identidad del chat: se genera automáticamente y solo se muestra dentro de la app.
    generarPIN();
  }

  // El PIN de acceso (seguridad del dispositivo) es independiente del PIN de chat.
  if (hayAccessPIN()) {
    mostrarPantallaBloqueo(false);
  } else {
    // Primera vez o migración: pedir crear PIN de acceso.
    mostrarPantallaBloqueo(true);
  }

  cambiarTab('chats');
  inicializarPreferencias();
  if (typeof window.inicializarSupabase === 'function') window.inicializarSupabase();
  if (miPIN) {
    await asegurarLlavesYRegistro();
    if (typeof window.conectarCanalRealtime === 'function') window.conectarCanalRealtime();
  }
  if (typeof window.verificarSeguridadEntorno === 'function') window.verificarSeguridadEntorno();
});

// ============================================
// UTILIDADES DE SEGURIDAD / PIN DE ACCESO
// ============================================
var ACCESS_PIN_KEY = 'kerix_access_pin_hash';

function esPINValidoFormato(pin) {
  return typeof pin === 'string' && /^[0-9A-F]{8}$/.test(pin.trim().toUpperCase());
}
function validarPIN(pin) { return esPINValidoFormato(pin); }

function esAccessPINValido(pin) {
  // PIN de acceso: 4-8 dígitos (fácil de recordar, separado de la identidad del chat).
  return typeof pin === 'string' && /^[0-9]{4,8}$/.test(pin.trim());
}

async function hashTexto(texto) {
  var data = new TextEncoder().encode(String(texto));
  var hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash)).map(function(b){ return b.toString(16).padStart(2,'0'); }).join('');
}

async function guardarAccessPIN(pin) {
  localStorage.setItem(ACCESS_PIN_KEY, await hashTexto('kerix-access:' + pin));
}

async function verificarAccessPIN(pin) {
  var guardado = localStorage.getItem(ACCESS_PIN_KEY);
  if (!guardado) return false;
  var h = await hashTexto('kerix-access:' + pin);
  return h === guardado;
}

function hayAccessPIN() {
  return !!localStorage.getItem(ACCESS_PIN_KEY);
}
function esPINBloqueado(pin) { return localStorage.getItem('pin_bloqueado_' + pin) === '1'; }
function bloquearPIN(pin) { localStorage.setItem('pin_bloqueado_' + pin, '1'); }
function desbloquearPIN(pin) { localStorage.removeItem('pin_bloqueado_' + pin); }

function mostrarPantallaBloqueo(modoSetup) {
  var lock = document.getElementById('pantallaBloqueo');
  if (lock) lock.style.display = 'flex';
  var btnDesbloquear = document.getElementById('btnDesbloquear');
  var btnConfig = document.getElementById('btnConfigPIN');
  var btnRec = document.getElementById('btnRecuperar');
  var input = document.getElementById('pinAccesoInput');
  var subt = document.querySelector('.bloqueo-subtitulo');
  var titulo = document.querySelector('.bloqueo-titulo');
  if (input) {
    input.maxLength = 8;
    input.placeholder = '••••';
    input.inputMode = 'numeric';
  }
  if (modoSetup) {
    if (btnDesbloquear) btnDesbloquear.style.display = 'none';
    if (btnConfig) { btnConfig.style.display = 'block'; btnConfig.innerText = 'Crear PIN de acceso'; }
    if (btnRec) btnRec.style.display = 'none';
    if (input) { input.style.display = 'none'; input.value = ''; }
    if (subt) subt.innerText = 'Crea un PIN de acceso (4-8 dígitos) para proteger la app en este dispositivo. Tu PIN de chat se genera aparte y se verá dentro de la app.';
    if (titulo) titulo.innerText = 'Protege tu acceso';
  } else {
    if (btnDesbloquear) btnDesbloquear.style.display = '';
    if (btnConfig) { btnConfig.style.display = 'none'; btnConfig.innerText = 'Configurar PIN nuevo'; }
    if (btnRec) btnRec.style.display = '';
    if (input) { input.style.display = ''; }
    if (subt) subt.innerText = 'Introduce tu PIN de acceso para entrar. (El PIN de chat es distinto y se ve dentro de la app).';
    if (titulo) titulo.innerText = 'Kerix Chat';
  }
}
function ocultarPantallaBloqueo() {
  var lock = document.getElementById('pantallaBloqueo');
  if (lock) lock.style.display = 'none';
}

async function desbloquearApp() {
  try {
    var input = document.getElementById('pinAccesoInput');
    var pin = input ? input.value.trim() : '';
    var err = document.getElementById('errorPIN');
    if (!esAccessPINValido(pin) || !(await verificarAccessPIN(pin))) {
      if (err) { err.style.display = 'block'; err.innerText = '❌ PIN de acceso incorrecto'; }
      return false;
    }
    if (err) err.style.display = 'none';
    if (input) input.value = '';
    ocultarPantallaBloqueo();
    if (!miPIN) generarPIN();
    cambiarTab('chats');
    // Recargar conversación activa si existía (la vista se limpia al bloquear).
    if (contactoActual) cargarHistorial(contactoActual);
    // Re-registrar push si ya hay permiso (no bloquea la UI)
    if (typeof window.registrarPushSubscription === 'function' && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      window.registrarPushSubscription().catch(function(){});
    }
    return true;
  } catch (e) {
    console.error('Error al desbloquear:', e);
    if (typeof customAlert === 'function') await customAlert('❌ No se pudo desbloquear. Intenta de nuevo.');
    return false;
  }
}

async function recuperarPIN() {
  // Restablece/crea el PIN DE ACCESO (no el PIN de identidad del chat).
  var esNuevo = !hayAccessPIN();
  var titulo = esNuevo ? '🔑 Crear PIN de acceso' : '🔑 Nuevo PIN de acceso';
  var nuevo = await customPrompt(titulo, 'Ingresa un PIN de acceso de 4 a 8 dígitos (solo números):', '', 'password');
  if (nuevo === null) return;
  var pin = String(nuevo).trim();
  if (!esAccessPINValido(pin)) { await customAlert('❌ El PIN de acceso debe tener entre 4 y 8 dígitos numéricos.'); return; }
  var confirmar = await customPrompt('🔑 Confirmar PIN', 'Confirma tu PIN de acceso:', '', 'password');
  if (confirmar === null) return;
  if (String(confirmar).trim() !== pin) { await customAlert('❌ Los PINs no coinciden.'); return; }

  if (!esNuevo) {
    var conf = await customConfirm('Se cambiará solo el PIN de acceso a la app. Tu identidad de chat NO se borrará. ¿Continuar?');
    if (!conf) return;
  }

  await guardarAccessPIN(pin);

  // Asegurar que exista identidad de chat (se muestra solo dentro de la app).
  if (!miPIN) generarPIN();
  var el = document.getElementById('menuMiPin'); if (el) el.innerText = miPIN;
  if (miPIN) {
    await asegurarLlavesYRegistro();
    if (typeof window.conectarCanalRealtime === 'function') window.conectarCanalRealtime();
  }
  if (typeof window.verificarSeguridadEntorno === 'function') window.verificarSeguridadEntorno();

  var err = document.getElementById('errorPIN');
  if (err) err.style.display = 'none';
  var input = document.getElementById('pinAccesoInput');
  if (input) input.value = '';
  ocultarPantallaBloqueo();
  cambiarTab('chats');
  await customAlert(esNuevo ? '✅ PIN de acceso creado. Ya puedes entrar.' : '✅ PIN de acceso actualizado. Tu identidad de chat se mantiene.', '🔑');
}

function configurarNuevoPIN() {
  recuperarPIN();
}

async function cambiarPIN() {
  // Cambia el PIN DE ACCESO (no la identidad de chat).
  if (!hayAccessPIN()) { await customAlert('❌ No hay PIN de acceso configurado.'); return; }
  var actual = await customPrompt('🔐 Cambiar PIN de acceso', 'Ingresa tu PIN de acceso actual:', '', 'password');
  if (actual === null) return;
  if (!esAccessPINValido(actual) || !(await verificarAccessPIN(String(actual).trim()))) { await customAlert('❌ PIN de acceso actual incorrecto.'); return; }

  var nuevo = await customPrompt('🔐 Nuevo PIN de acceso', 'Ingresa el nuevo PIN (4-8 dígitos numéricos):', '', 'password');
  if (nuevo === null) return;
  var pinNuevo = String(nuevo).trim();
  if (!esAccessPINValido(pinNuevo)) { await customAlert('❌ El PIN de acceso debe tener entre 4 y 8 dígitos numéricos.'); return; }

  var confirmar = await customPrompt('🔐 Confirmar PIN', 'Confirma tu nuevo PIN de acceso:', '', 'password');
  if (confirmar === null) return;
  if (String(confirmar).trim() !== pinNuevo) { await customAlert('❌ Los PINs no coinciden.'); return; }

  await guardarAccessPIN(pinNuevo);
  await customAlert('✅ PIN de acceso actualizado.');
}

async function resetEmergenciaCompleto() { await ejecutarResetEmergencia(); }

function toggleModoPrivado() {
  var chk = document.getElementById('toggleModoPrivado');
  if (!chk) return;
  prefs.soloContactos = chk.checked;
  localStorage.setItem('kerix_modo_privado', chk.checked ? '1' : '0');
  renderizarListaChats(); renderizarContactos();
}

function inicializarPreferencias() {
  try {
    var raw = localStorage.getItem('kerix_prefs');
    if (raw) {
      var p = JSON.parse(raw);
      prefs.autoEliminarDias = p.autoEliminarDias || p.autoEliminarMin || 0;
      prefs.rotacionClavesDias = p.rotacionClavesDias || 0;
      prefs.forwardSecrecy = !!p.forwardSecrecy;
      prefs.soloContactos = !!p.soloContactos;
    }
  } catch (e) { /* preferencias corruptas: se ignoran */ }
  var selAuto = document.getElementById('prefAutoDestruccion');
  if (selAuto) {
    selAuto.value = String(prefs.autoEliminarDias || 0);
    selAuto.addEventListener('change', function() {
      prefs.autoEliminarDias = parseInt(selAuto.value, 10) || 0;
      localStorage.setItem('kerix_prefs', JSON.stringify(prefs));
    });
  }
  var selRot = document.getElementById('prefRotacionClaves');
  if (selRot) {
    selRot.value = String(prefs.rotacionClavesDias);
    selRot.addEventListener('change', function() {
      prefs.rotacionClavesDias = parseInt(selRot.value, 10) || 0;
      localStorage.setItem('kerix_prefs', JSON.stringify(prefs));
    });
  }
  var chkPriv = document.getElementById('toggleModoPrivado');
  if (chkPriv) { chkPriv.checked = !!prefs.soloContactos; chkPriv.addEventListener('change', toggleModoPrivado); }
}

// ============================================
// MODAL DE OPCIONES DEL CHAT
// ============================================
function abrirOpcionesChat() {
  var modal = document.getElementById('modalOpcionesChat');
  if (modal) modal.classList.add('active');
}
function cerrarModalOpcionesChat() {
  var modal = document.getElementById('modalOpcionesChat');
  if (modal) modal.classList.remove('active');
}

async function editarAliasContacto() {
  if (!contactoActual) { await customAlert('Selecciona un contacto primero.'); return; }
  var actual = obtenerNombreContacto(contactoActual);
  var nuevo = await customPrompt('👤 Identificación', 'Cambia el alias para (' + contactoActual + '):', actual);
  if (nuevo !== null && nuevo.trim()) { guardarContactoLocal(contactoActual, nuevo.trim()); renderizarListaChats(); renderizarContactos(); }
}

function bloquearContactoActual() {
  if (!contactoActual) return;
  bloquearPIN(contactoActual);
  if (typeof window.customAlert === 'function') window.customAlert('🚫 PIN bloqueado: ' + contactoActual);
  renderizarListaChats(); renderizarContactos();
}
function desbloquearContactoActual() {
  if (!contactoActual) return;
  desbloquearPIN(contactoActual);
  if (typeof window.customAlert === 'function') window.customAlert('✅ PIN desbloqueado: ' + contactoActual);
  renderizarListaChats(); renderizarContactos();
}

async function eliminarContactoActual() {
  if (!contactoActual) return;
  var conf = await customConfirm('¿Eliminar al contacto ' + contactoActual + '?');
  if (!conf) return;
  localStorage.removeItem('contacto_' + contactoActual);
  localStorage.removeItem('last_msg_' + contactoActual);
  localStorage.removeItem('clave_pub_' + contactoActual);
  localStorage.removeItem('pin_bloqueado_' + contactoActual);
  delete mensajesNoLeidos[contactoActual];
  renderizarListaChats(); renderizarContactos();
  cerrarChat();
  await customAlert('✅ Contacto eliminado.');
}

async function enviarArchivoAdjunto(files) {
  if (!files || !files.length) return;
  var input = document.getElementById('archivoInput');
  var file = files[0];
  if (!contactoActual) { await customAlert('Selecciona un contacto primero.'); if (input) input.value = ''; return; }
  if (!miPIN) { await customAlert('❌ No hay identidad local activa.'); if (input) input.value = ''; return; }
  if (file.size > 10 * 1024 * 1024) { await customAlert('❌ El archivo supera el límite de 10 MB.'); if (input) input.value = ''; return; }

  var clavePubContacto = localStorage.getItem('clave_pub_' + contactoActual);
  var clavePubPropia = localStorage.getItem('clave_pub_propia_' + miPIN);
  if (!clavePubContacto && typeof SupabaseUsuarios !== 'undefined') {
    try { var u = await SupabaseUsuarios.obtenerUsuario(contactoActual); if (u && u.clave_publica) { clavePubContacto = u.clave_publica; localStorage.setItem('clave_pub_' + contactoActual, clavePubContacto); } } catch (e) { console.error(e); }
  }
  if (!clavePubContacto || !clavePubPropia) { await customAlert('❌ Faltan llaves criptográficas para enviar el archivo.'); if (input) input.value = ''; return; }
  if (typeof clienteSupabase === 'undefined' || !clienteSupabase) { await customAlert('❌ Conexión no disponible.'); if (input) input.value = ''; return; }

  try {
    await customAlert('🔐 Cifrando y enviando archivo...', '📎');
    var buffer = await file.arrayBuffer();
    var aesKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, aesKey, buffer);
    var rawAes = await crypto.subtle.exportKey('raw', aesKey);

    async function wrapKey(pubPem) {
      var clean = pubPem.replace(/-----BEGIN PUBLIC KEY-----/, '').replace(/-----END PUBLIC KEY-----/, '').replace(/[\r\n\s]+/g, '');
      var bin = atob(clean);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var pubKey = await crypto.subtle.importKey('spki', bytes.buffer, { name: 'RSA-OAEP', hash: 'SHA-256' }, true, ['encrypt']);
      var wrapped = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, pubKey, rawAes);
      return arrayBufferToBase64(wrapped);
    }

    var wrappedReceptor = await wrapKey(clavePubContacto);
    var wrappedEmisor = await wrapKey(clavePubPropia);

    var safeName = (file.name || 'archivo').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    var path = miPIN + '/' + Date.now() + '_' + Math.random().toString(16).slice(2) + '_' + safeName + '.enc';

    var up = await clienteSupabase.storage.from('chat-files').upload(path, new Blob([encrypted]), { contentType: 'application/octet-stream', upsert: false });
    if (up.error) throw up.error;

    var meta = {
      tipo: 'file-e2ee-v1',
      nombre: file.name || 'archivo',
      mime: file.type || 'application/octet-stream',
      tamano: file.size,
      storagePath: path,
      iv: arrayBufferToBase64(iv.buffer),
      wrappedKeyReceptor: wrappedReceptor,
      wrappedKeyEmisor: wrappedEmisor
    };

    var mensajeDB = {
      pin_remitente: miPIN,
      pin_destinatario: contactoActual,
      mensaje_cifrado: JSON.stringify(meta),
      nonce: meta.iv,
      enviado_en: new Date().toISOString(),
      leido: false,
      tipo_mensaje: 'file-e2ee'
    };
    var data = await SupabaseMensajes.enviarMensajePayload(mensajeDB);
    var idCreado = (data && data[0]) ? data[0].id : 'temp_' + Date.now();
    localStorage.setItem('last_msg_' + contactoActual, '📎 Archivo');
    appendMessageToUI(miPIN, '📎 ' + (file.name || 'archivo'), true, idCreado);
    renderizarListaChats();
    await customAlert('✅ Archivo cifrado enviado.', '📎');
  } catch (e) {
    console.error('Error enviando archivo:', e);
    await customAlert('❌ No se pudo enviar el archivo. Verifica que el bucket "chat-files" exista en Supabase y tenga permisos.');
  } finally {
    if (input) input.value = '';
  }
}

// Compat: nombre anterior
async function mostrarArchivoAdjunto(files) { return enviarArchivoAdjunto(files); }

// Exposición Global Completa
window.abrirMenu = abrirMenu; window.cerrarMenu = cerrarMenu; window.cambiarTab = cambiarTab; window.abrirChat = abrirChat; window.cerrarChat = cerrarChat;
window.mostrarModalAgregar = mostrarModalAgregar; window.cerrarModalAgregar = cerrarModalAgregar; window.agregarContacto = agregarContacto;
window.enviarMensaje = enviarMensaje; window.customAlert = customAlert; window.customConfirm = customConfirm; window.customPrompt = customPrompt;
window.generarPIN = generarPIN; window.copiarPIN = copiarPIN; window.exportarConfiguracion = exportarConfiguracion; window.limpiarChatActual = limpiarChatActual;
window.ejecutarResetEmergencia = ejecutarResetEmergencia; window.renderizarListaChats = renderizarListaChats; window.renderizarContactos = renderizarContactos; window.procesarMensajeEntrante = procesarMensajeEntrante;
window.validarPIN = validarPIN; window.desbloquearApp = desbloquearApp; window.recuperarPIN = recuperarPIN; window.configurarNuevoPIN = configurarNuevoPIN;
window.cambiarPIN = cambiarPIN; window.resetEmergenciaCompleto = resetEmergenciaCompleto; window.toggleModoPrivado = toggleModoPrivado;
window.abrirOpcionesChat = abrirOpcionesChat; window.cerrarModalOpcionesChat = cerrarModalOpcionesChat; window.editarAliasContacto = editarAliasContacto;
window.bloquearContactoActual = bloquearContactoActual; window.desbloquearContactoActual = desbloquearContactoActual; window.eliminarContactoActual = eliminarContactoActual;
window.mostrarArchivoAdjunto = mostrarArchivoAdjunto; window.esPINBloqueado = esPINBloqueado; window.mostrarPantallaBloqueo = mostrarPantallaBloqueo; window.ocultarPantallaBloqueo = ocultarPantallaBloqueo;
