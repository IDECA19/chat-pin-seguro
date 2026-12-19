/**
 * js/webrtc.js
 * Control de streams multimedia P2P directos para llamadas y videollamadas E2EE nativas.
 */

var localStream = null;
var peerConnection = null;
var llamanteActualPin = null;
var pinRemotoLlamada = null;
var llamadaConVideo = false;
var pendingIceCandidates = [];

function obtenerIceServers() {
  var stun = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ];
  // Configuración opcional (sin credenciales hardcodeadas):
  // window.KERIX_RTC_CONFIG = { iceServers: [ { urls:'stun:...', }, { urls:'turn:...', username:'...', credential:'...' } ] }
  // o window.KERIX_TURN = { urls: 'turn:turn.example.com:3478', username: 'user', credential: 'pass' }
  try {
    var cfg = window.KERIX_RTC_CONFIG;
    if (cfg && Array.isArray(cfg.iceServers) && cfg.iceServers.length) return cfg.iceServers;
    var turn = window.KERIX_TURN;
    if (turn && turn.urls) return stun.concat([turn]);
  } catch (e) { /* usar STUN por defecto */ }
  return stun;
}

function crearPeerConnection() {
  return new RTCPeerConnection({ iceServers: obtenerIceServers() });
}

// Contador de duración de la llamada activa
var timerLlamada = null;
function iniciarContadorLlamada() {
  detenerContadorLlamada();
  var el = document.getElementById('llamadaTimer');
  var inicio = Date.now();
  timerLlamada = setInterval(function() {
    var diff = Math.floor((Date.now() - inicio) / 1000);
    var mm = String(Math.floor(diff / 60)).padStart(2, '0');
    var ss = String(diff % 60).padStart(2, '0');
    if (el) el.innerText = mm + ':' + ss;
  }, 1000);
}
function detenerContadorLlamada() {
  if (timerLlamada) { clearInterval(timerLlamada); timerLlamada = null; }
  var el = document.getElementById('llamadaTimer');
  if (el) el.innerText = '00:00';
}

// Envía un broadcast por el canal Realtime del destinatario
function enviarPorCanal(pinDestinatario, tipoEvento, payload) {
  if (!pinDestinatario) return;
  if (typeof obtenerCanalRealtime !== 'function') return;
  var canal = obtenerCanalRealtime(pinDestinatario);
  if (!canal) return;
  var send = function() { try { canal.send({ type: 'broadcast', event: tipoEvento, payload: payload }); } catch(e) { console.warn(e); } };
  if (typeof canalesSuscritos !== 'undefined' && canalesSuscritos[pinDestinatario]) send();
  else if (typeof suscribirCanalRealtime === 'function') suscribirCanalRealtime(pinDestinatario).then(send).catch(function(){});
}

async function drenarIcePendientes() {
  if (!peerConnection || !peerConnection.remoteDescription) return;
  var cola = pendingIceCandidates.slice();
  pendingIceCandidates = [];
  for (var i = 0; i < cola.length; i++) {
    try {
      await peerConnection.addIceCandidate(new RTCIceCandidate(cola[i]));
    } catch (e) {
      console.warn('ICE candidate pendiente ignorado:', e);
    }
  }
}

function _configurarPeerConnection(pc, pinRemoto) {
  pc.ontrack = function(event) {
    var videoRemoto = document.getElementById('videoRemoto');
    var audioRemoto = document.getElementById('audioRemoto');
    if (videoRemoto && event.streams[0]) {
      videoRemoto.srcObject = event.streams[0];
    }
    if (audioRemoto && event.streams[0]) {
      audioRemoto.srcObject = event.streams[0];
    }
  };

  pc.onicecandidate = function(event) {
    if (event.candidate) {
      enviarPorCanal(pinRemoto, 'ice-candidate', { de: miPIN, para: pinRemoto, candidate: event.candidate });
    }
  };

  pc.onconnectionstatechange = function() {
    var st = pc.connectionState;
    if (st === 'failed' || st === 'disconnected' || st === 'closed') {
      // evitar bucle si ya colgamos
      if (peerConnection === pc) colgarLlamada(false);
    }
  };
}

// Controles de la llamada: silenciar micrófono y alternar cámara
function silenciarLlamada() {
  if (!localStream) return;
  var desactivado = false;
  localStream.getAudioTracks().forEach(function(track) {
    track.enabled = !track.enabled;
    if (!track.enabled) desactivado = true;
  });
  if (typeof window.customAlert === 'function') window.customAlert(desactivado ? '🔇 Micrófono silenciado.' : '🔊 Micrófono activado.');
}
function alternarCamaraLlamada() {
  if (!localStream) return;
  var videoTracks = localStream.getVideoTracks();
  if (!videoTracks.length) { if (typeof window.customAlert === 'function') window.customAlert('❌ No hay cámara activa.'); return; }
  var nuevoEstado = !videoTracks[0].enabled;
  videoTracks.forEach(function(track) { track.enabled = nuevoEstado; });
  if (typeof window.customAlert === 'function') window.customAlert(nuevoEstado ? '📷 Cámara activada.' : '📷 Cámara desactivada.');
}

// ============================================
// EMISIÓN: INICIAR LLAMADA OUTBOUND
// ============================================
async function iniciarLlamadaWebRTC(pinDestinatario, conVideo) {
  try {
    if (!pinDestinatario) { if (typeof window.customAlert === 'function') window.customAlert('Selecciona un contacto primero.'); return; }
    if (!miPIN) { if (typeof window.customAlert === 'function') window.customAlert('No hay identidad local activa.'); return; }
    console.log('📞 Preparando llamada P2P hacia: ' + pinDestinatario);
    llamadaConVideo = !!conVideo;
    pinRemotoLlamada = pinDestinatario;
    llamanteActualPin = pinDestinatario;
    pendingIceCandidates = [];

    var panelLlamada = document.getElementById('pantallaLlamada');
    if (panelLlamada) panelLlamada.style.display = 'flex';
    iniciarContadorLlamada();

    var txtNombre = document.getElementById('llamadaContactoNombre');
    if (txtNombre && typeof window.obtenerNombreContacto === 'function') {
      txtNombre.innerText = window.obtenerNombreContacto(pinDestinatario);
    }

    localStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: !!conVideo
    });

    var videoLocal = document.getElementById('videoLocal');
    if (videoLocal) {
      videoLocal.srcObject = localStream;
      videoLocal.style.display = conVideo ? 'block' : 'none';
    }

    peerConnection = crearPeerConnection();
    _configurarPeerConnection(peerConnection, pinDestinatario);

    localStream.getTracks().forEach(function(track) {
      peerConnection.addTrack(track, localStream);
    });

    var offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);

    enviarPorCanal(pinDestinatario, 'llamada-oferta', { de: miPIN, para: pinDestinatario, sdp: offer, video: !!conVideo });

  } catch (e) {
    console.error('Error al iniciar WebRTC:', e);
    if (typeof window.customAlert === 'function') window.customAlert('Fallo al acceder al hardware multimedia.');
    colgarLlamada(true);
  }
}

// ============================================
// RECEPCIÓN: PROCESAR SEÑALIZACIÓN ENTRANTE
// ============================================
async function procesarOfertaLlamada(payload) {
  if (!payload || !payload.de || !payload.sdp) return;

  // Llamada ocupada: no sobrescribir la llamada en curso.
  if (peerConnection || pinRemotoLlamada) {
    enviarPorCanal(payload.de, 'llamada-fin', { de: miPIN, para: payload.de, motivo: 'ocupado' });
    return;
  }

  llamanteActualPin = payload.de;
  pinRemotoLlamada = payload.de;
  llamadaConVideo = !!payload.video;
  pendingIceCandidates = [];

  var modal = document.getElementById('modalLlamadaEntrante');
  var txtNombre = document.getElementById('llamadaEntranteNombre');
  var txtTipo = document.getElementById('llamadaEntranteTipo');

  if (modal) {
    if (txtNombre && typeof window.obtenerNombreContacto === 'function') {
      txtNombre.innerText = window.obtenerNombreContacto(payload.de);
    }
    if (txtTipo) {
      txtTipo.innerText = payload.video ? 'Videollamada entrante...' : 'Llamada de voz entrante...';
    }
    var avatar = document.getElementById('llamadaEntranteAvatar');
    if (avatar) {
      var nombreLlamada = (typeof obtenerNombreContacto === 'function') ? obtenerNombreContacto(payload.de) : payload.de;
      avatar.innerText = (nombreLlamada || payload.de).charAt(0).toUpperCase();
    }
    modal.classList.add('active');
  }

  peerConnection = crearPeerConnection();
  _configurarPeerConnection(peerConnection, payload.de);
  await peerConnection.setRemoteDescription(new RTCSessionDescription(payload.sdp));
  await drenarIcePendientes();
}

async function aceptarLlamadaEntrante() {
  var modal = document.getElementById('modalLlamadaEntrante');
  if (modal) modal.classList.remove('active');
  if (!llamanteActualPin) { colgarLlamada(false); return; }

  try {
    var panelLlamada = document.getElementById('pantallaLlamada');
    if (panelLlamada) panelLlamada.style.display = 'flex';
    iniciarContadorLlamada();
    var txtNombre = document.getElementById('llamadaContactoNombre');
    if (txtNombre && typeof window.obtenerNombreContacto === 'function') {
      txtNombre.innerText = window.obtenerNombreContacto(llamanteActualPin);
    }

    localStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: llamadaConVideo
    });

    var videoLocal = document.getElementById('videoLocal');
    if (videoLocal) {
      videoLocal.srcObject = localStream;
      videoLocal.style.display = llamadaConVideo ? 'block' : 'none';
    }

    localStream.getTracks().forEach(function(track) {
      peerConnection.addTrack(track, localStream);
    });

    var answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);

    enviarPorCanal(llamanteActualPin, 'llamada-respuesta', { de: miPIN, para: llamanteActualPin, sdp: answer });

  } catch (e) {
    console.error('Error al aceptar llamada:', e);
    colgarLlamada(true);
  }
}

function rechazarLlamadaEntrante() {
  var remoto = llamanteActualPin || pinRemotoLlamada;
  var modal = document.getElementById('modalLlamadaEntrante');
  if (modal) modal.classList.remove('active');
  if (remoto) enviarPorCanal(remoto, 'llamada-fin', { de: miPIN, para: remoto, motivo: 'rechazada' });
  colgarLlamada(false);
}

async function procesarRespuestaLlamada(payload) {
  if (!payload || !payload.sdp) return;
  if (peerConnection) {
    try {
      await peerConnection.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      await drenarIcePendientes();
    } catch (e) { console.warn('Error al aplicar respuesta WebRTC:', e); }
  }
}

async function procesarIceCandidate(payload) {
  if (!payload || !payload.candidate) return;
  if (!peerConnection || !peerConnection.remoteDescription) {
    // Carrera ICE: llega antes que la descripción remota; encolar.
    pendingIceCandidates.push(payload.candidate);
    return;
  }
  try {
    await peerConnection.addIceCandidate(new RTCIceCandidate(payload.candidate));
  } catch (e) { console.warn('ICE candidate ignorado:', e); }
}

function procesarFinLlamada(payload) {
  // El otro lado colgó / rechazó / ocupado
  colgarLlamada(false);
}

function colgarLlamada(notificarRemoto) {
  var remoto = pinRemotoLlamada || llamanteActualPin;
  if (notificarRemoto !== false && remoto && miPIN) {
    enviarPorCanal(remoto, 'llamada-fin', { de: miPIN, para: remoto, motivo: 'colgar' });
  }

  if (localStream) {
    try { localStream.getTracks().forEach(function(track) { track.stop(); }); } catch (e) {}
    localStream = null;
  }
  if (peerConnection) {
    try { peerConnection.ontrack = null; peerConnection.onicecandidate = null; peerConnection.onconnectionstatechange = null; peerConnection.close(); } catch (e) { /* ignore */ }
    peerConnection = null;
  }

  var panelLlamada = document.getElementById('pantallaLlamada');
  if (panelLlamada) panelLlamada.style.display = 'none';
  var videoLocal = document.getElementById('videoLocal');
  if (videoLocal) { videoLocal.srcObject = null; videoLocal.style.display = 'none'; }
  var videoRemoto = document.getElementById('videoRemoto');
  if (videoRemoto) { videoRemoto.srcObject = null; }
  var audioRemoto = document.getElementById('audioRemoto');
  if (audioRemoto) { audioRemoto.srcObject = null; }

  detenerContadorLlamada();
  pendingIceCandidates = [];

  var modal = document.getElementById('modalLlamadaEntrante');
  if (modal) modal.classList.remove('active');
  llamanteActualPin = null;
  pinRemotoLlamada = null;
  llamadaConVideo = false;
}

window.addEventListener('DOMContentLoaded', function() {
  var btnAceptar = document.getElementById('btnAceptarLlamada');
  if (btnAceptar) btnAceptar.addEventListener('click', aceptarLlamadaEntrante);

  var btnRechazar = document.getElementById('btnRechazarLlamada');
  if (btnRechazar) btnRechazar.addEventListener('click', rechazarLlamadaEntrante);

  var btnColgar = document.getElementById('btnColgar');
  if (btnColgar) btnColgar.addEventListener('click', function() { colgarLlamada(true); });
});

window.iniciarLlamadaWebRTC = iniciarLlamadaWebRTC;
window.procesarOfertaLlamada = procesarOfertaLlamada;
window.procesarRespuestaLlamada = procesarRespuestaLlamada;
window.procesarIceCandidate = procesarIceCandidate;
window.procesarFinLlamada = procesarFinLlamada;
window.colgarLlamada = colgarLlamada;
window.silenciarLlamada = silenciarLlamada;
window.alternarCamaraLlamada = alternarCamaraLlamada;
window.aceptarLlamadaEntrante = aceptarLlamadaEntrante;
window.rechazarLlamadaEntrante = rechazarLlamadaEntrante;
