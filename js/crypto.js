/**
 * js/crypto.js
 * Motor criptográfico de alta seguridad: AES-256-GCM y RSA-OAEP (SHA-256).
 * Incluye migración segura de clave privada desde localStorage a IndexedDB.
 */

var _pubKeyCache = new Map();
var _privKeyCache = { pem: null, key: null, pin: null };
var _idbPromise = null;

function _abrirKeyDB() {
  if (_idbPromise) return _idbPromise;
  _idbPromise = new Promise(function(resolve, reject) {
    try {
      if (!window.indexedDB) { reject(new Error('IndexedDB no disponible')); return; }
      var req = indexedDB.open('kerix-crypto', 1);
      req.onupgradeneeded = function() {
        var db = req.result;
        if (!db.objectStoreNames.contains('keys')) db.createObjectStore('keys');
      };
      req.onsuccess = function() { resolve(req.result); };
      req.onerror = function() { reject(req.error || new Error('No se pudo abrir IndexedDB')); };
    } catch (e) { reject(e); }
  }).catch(function(e) { _idbPromise = null; throw e; });
  return _idbPromise;
}

function _idbGet(storeName, key) {
  return _abrirKeyDB().then(function(db) {
    return new Promise(function(resolve, reject) {
      var tx = db.transaction(storeName, 'readonly');
      var store = tx.objectStore(storeName);
      var req = store.get(key);
      req.onsuccess = function() { resolve(req.result); };
      req.onerror = function() { reject(req.error); };
    });
  });
}

function _idbPut(storeName, key, value) {
  return _abrirKeyDB().then(function(db) {
    return new Promise(function(resolve, reject) {
      var tx = db.transaction(storeName, 'readwrite');
      var store = tx.objectStore(storeName);
      var req = store.put(value, key);
      req.onsuccess = function() { resolve(true); };
      req.onerror = function() { reject(req.error); };
    });
  });
}

function _idbDelete(storeName, key) {
  return _abrirKeyDB().then(function(db) {
    return new Promise(function(resolve, reject) {
      var tx = db.transaction(storeName, 'readwrite');
      var store = tx.objectStore(storeName);
      var req = store.delete(key);
      req.onsuccess = function() { resolve(true); };
      req.onerror = function() { reject(req.error); };
    });
  });
}

function _normalizarPem(pem) {
  return String(pem || '').replace(/\r\n/g, '\n').trim();
}

function _pemToArrayBuffer(pem, begin, end) {
  var clean = _normalizarPem(pem).replace(begin, '').replace(end, '').replace(/[\r\n\s]+/g, '');
  return base64ToArrayBuffer(clean);
}

function base64ToArrayBuffer(base64) {
  var binaryString = window.atob(String(base64 || '').trim());
  var len = binaryString.length;
  var bytes = new Uint8Array(len);
  for (var i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

function arrayBufferToBase64(buffer) {
  var binary = '';
  var bytes = new Uint8Array(buffer);
  var len = bytes.byteLength;
  for (var i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

async function _importarPublicKeyPem(pem) {
  var norm = _normalizarPem(pem);
  if (_pubKeyCache.has(norm)) return _pubKeyCache.get(norm);
  var keyBuffer = _pemToArrayBuffer(norm, /-----BEGIN PUBLIC KEY-----/, /-----END PUBLIC KEY-----/);
  var key = await window.crypto.subtle.importKey('spki', keyBuffer, { name: 'RSA-OAEP', hash: 'SHA-256' }, true, ['encrypt']);
  _pubKeyCache.set(norm, key);
  return key;
}

async function guardarClavePrivadaSegura(pin, privateKey, pemLegacy) {
  var id = 'priv_' + pin;
  try {
    await _idbPut('keys', id, { type: 'private', pin: pin, key: privateKey, createdAt: Date.now() });
    // Migración segura: quitar PEM en texto plano de localStorage si ya quedó en IndexedDB.
    localStorage.removeItem('clave_privada_' + pin);
    return true;
  } catch (e) {
    // Fallback de compatibilidad: conservar PEM legacy si IndexedDB falla.
    if (pemLegacy) localStorage.setItem('clave_privada_' + pin, pemLegacy);
    console.warn('No se pudo guardar clave privada en IndexedDB, se usa fallback localStorage:', e);
    return false;
  }
}

async function obtenerClavePrivadaActual(pin) {
  var miPinActual = pin || (typeof miPIN !== 'undefined' && miPIN ? miPIN : localStorage.getItem('kerix_mi_pin'));
  if (!miPinActual) throw new Error('PIN no disponible.');

  // 1) IndexedDB (preferido)
  try {
    var rec = await _idbGet('keys', 'priv_' + miPinActual);
    if (rec && rec.key) {
      if (_privKeyCache.pin === miPinActual && _privKeyCache.key) return _privKeyCache.key;
      _privKeyCache = { pem: null, key: rec.key, pin: miPinActual };
      return rec.key;
    }
  } catch (e) {
    // continuar con fallback legacy
  }

  // 2) Legacy localStorage (migración automática)
  var miClavePrivadaPem = localStorage.getItem('clave_privada_' + miPinActual);
  if (!miClavePrivadaPem) throw new Error('Clave privada local no encontrada.');
  if (_privKeyCache.key && _privKeyCache.pem === miClavePrivadaPem && _privKeyCache.pin === miPinActual) {
    return _privKeyCache.key;
  }
  var privateKeyBuffer = _pemToArrayBuffer(miClavePrivadaPem, /-----BEGIN PRIVATE KEY-----/, /-----END PRIVATE KEY-----/);
  var key = await window.crypto.subtle.importKey('pkcs8', privateKeyBuffer, { name: 'RSA-OAEP', hash: 'SHA-256' }, true, ['decrypt']);
  _privKeyCache = { pem: miClavePrivadaPem, key: key, pin: miPinActual };
  // Migrar a IndexedDB y eliminar PEM plano (best effort)
  guardarClavePrivadaSegura(miPinActual, key, miClavePrivadaPem).catch(function(){});
  return key;
}

async function exportarClavePrivadaPEM(pin) {
  var miPinActual = pin || (typeof miPIN !== 'undefined' && miPIN ? miPIN : localStorage.getItem('kerix_mi_pin'));
  // Legacy
  var pem = localStorage.getItem('clave_privada_' + miPinActual);
  if (pem) return pem;
  // IndexedDB
  var key = await obtenerClavePrivadaActual(miPinActual);
  var pkcs8 = await window.crypto.subtle.exportKey('pkcs8', key);
  return _bufToPem(pkcs8, true);
}

function _bufToPem(buf, isPriv) {
  var b64 = arrayBufferToBase64(buf);
  return (isPriv ? '-----BEGIN PRIVATE KEY-----\n' : '-----BEGIN PUBLIC KEY-----\n') + b64 + (isPriv ? '\n-----END PRIVATE KEY-----' : '\n-----END PUBLIC KEY-----');
}

async function borrarClavePrivadaSegura(pin) {
  var miPinActual = pin || (typeof miPIN !== 'undefined' && miPIN ? miPIN : localStorage.getItem('kerix_mi_pin'));
  try { await _idbDelete('keys', 'priv_' + miPinActual); } catch (e) { /* ignore */ }
  localStorage.removeItem('clave_privada_' + miPinActual);
  if (_privKeyCache.pin === miPinActual) _privKeyCache = { pem: null, key: null, pin: null };
}

async function limpiarAlmacenClaves() {
  try {
    var db = await _abrirKeyDB();
    await new Promise(function(resolve, reject) {
      var tx = db.transaction('keys', 'readwrite');
      var store = tx.objectStore('keys');
      var req = store.clear();
      req.onsuccess = function() { resolve(true); };
      req.onerror = function() { reject(req.error); };
    });
  } catch (e) { /* ignore */ }
  _privKeyCache = { pem: null, key: null, pin: null };
  _pubKeyCache.clear();
}

/**
 * Cifra un texto plano usando AES-GCM y genera una doble envoltura RSA:
 * una con la clave pública del receptor y otra con la clave pública del emisor.
 */
async function cifrarMensajeE2EE(textoPlano, clavePublicaReceptorPem, clavePublicaEmisorPem) {
  try {
    var encoder = new TextEncoder();
    var dataText = encoder.encode(textoPlano);

    // 1. Generar la clave simétrica única AES-GCM
    var aesKey = await window.crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );

    // 2. Generar el Vector de Inicialización (IV)
    var iv = window.crypto.getRandomValues(new Uint8Array(12));

    // 3. Cifrar el contenido del mensaje
    var ciphertextBuffer = await window.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv },
      aesKey,
      dataText
    );

    var rawAesKey = await window.crypto.subtle.exportKey('raw', aesKey);

    // 4. Envoltura para el RECEPTOR
    var rtcRecKey = await _importarPublicKeyPem(clavePublicaReceptorPem);
    var wrappedKeyReceptor = await window.crypto.subtle.encrypt({ name: 'RSA-OAEP' }, rtcRecKey, rawAesKey);

    // 5. Envoltura para el EMISOR (Tú mismo)
    var rtcEmiKey = await _importarPublicKeyPem(clavePublicaEmisorPem);
    var wrappedKeyEmisor = await window.crypto.subtle.encrypt({ name: 'RSA-OAEP' }, rtcEmiKey, rawAesKey);

    return {
      ciphertext: arrayBufferToBase64(ciphertextBuffer),
      iv: arrayBufferToBase64(iv),
      wrappedKeyReceptor: arrayBufferToBase64(wrappedKeyReceptor),
      wrappedKeyEmisor: arrayBufferToBase64(wrappedKeyEmisor)
    };
  } catch (err) {
    console.error('❌ Error en el motor de cifrado híbrido dual:', err);
    throw err;
  }
}

/**
 * Descifra el payload empaquetado utilizando la clave privada local RSA.
 */
async function descifrarMensajeE2EE(payloadCifrado, claveAESEnvueltaB64) {
  try {
    if (!payloadCifrado || !payloadCifrado.ciphertext || !payloadCifrado.iv || !claveAESEnvueltaB64) {
      return '';
    }

    var rtcPrivateKey = await obtenerClavePrivadaActual();

    var wrappedKeyBuffer = base64ToArrayBuffer(claveAESEnvueltaB64);
    var decryptedKeyBuffer = await window.crypto.subtle.decrypt({ name: 'RSA-OAEP' }, rtcPrivateKey, wrappedKeyBuffer);

    var aesKey = await window.crypto.subtle.importKey('raw', decryptedKeyBuffer, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);

    var ivBuffer = base64ToArrayBuffer(payloadCifrado.iv);
    var ciphertextBuffer = base64ToArrayBuffer(payloadCifrado.ciphertext);

    var decryptedTextBuffer = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: ivBuffer }, aesKey, ciphertextBuffer);

    return new TextDecoder().decode(decryptedTextBuffer);
  } catch (err) {
    throw err;
  }
}

console.log('🔑 Módulo criptográfico (crypto.js) unificado y acoplado con blindaje dual (Remitente/Destinatario).');
window.cifrarMensajeE2EE = cifrarMensajeE2EE;
window.descifrarMensajeE2EE = descifrarMensajeE2EE;
window.obtenerClavePrivadaActual = obtenerClavePrivadaActual;
window.guardarClavePrivadaSegura = guardarClavePrivadaSegura;
window.exportarClavePrivadaPEM = exportarClavePrivadaPEM;
window.borrarClavePrivadaSegura = borrarClavePrivadaSegura;
window.limpiarAlmacenClaves = limpiarAlmacenClaves;
