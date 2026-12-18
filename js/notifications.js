/**
 * js/notifications.js
 * Gestión de notificaciones visuales nativas y alertas sonoras estructuradas.
 */

// IMPORTANTE: reemplaza con tu VAPID PUBLIC KEY real (base64url).
// Genera el par con: npx web-push generate-vapid-keys
var VAPID_PUBLIC_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRrc21vdGVpaWRqcHltZXh0cmdqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODExMTE5NDksImV4cCI6MjA5NjY4Nzk0OX0.V3j0zJpRAMxkxNpwIzLhWQozU2SncO5EDcDMQ7VoxmA';

async function solicitarPermisoNotificaciones() {
  if (!('Notification' in window)) {
    console.warn('Este navegador no soporta notificaciones de escritorio.');
    return;
  }
  if (Notification.permission !== 'granted' && Notification.permission !== 'denied') {
    await Notification.requestPermission();
  }
}

function dispararNotificacionVisual(remitentePin, texto) {
  // Verificar si las notificaciones visuales están habilitadas en las preferencias
  if (typeof prefsNotificaciones !== 'undefined' && !prefsNotificaciones.visuales) return;

  // Alerta de audio sintética empleando la API de síntesis de audio para evitar carga de archivos estáticos
  reproducirSonidoAlerta();

  // Notificación nativa solo si está habilitada en las preferencias y el permiso fue concedido
  if ((typeof prefsNotificaciones === 'undefined' || prefsNotificaciones.nativas) &&
      'Notification' in window && Notification.permission === 'granted') {
    var alias = typeof window.obtenerNombreContacto === 'function' ? window.obtenerNombreContacto(remitentePin) : remitentePin;
    var titulo = '🔒 Kerix Secure (' + alias + ')';
    var opciones = { body: texto, icon: 'icon.png', badge: 'badge.png', tag: 'kerix-msg-' + remitentePin };
    if (navigator.serviceWorker && navigator.serviceWorker.ready) {
      navigator.serviceWorker.ready.then(function(reg) {
        if (reg && reg.showNotification) return reg.showNotification(titulo, opciones);
        return new Notification(titulo, opciones);
      }).catch(function() { try { new Notification(titulo, opciones); } catch (e) {} });
    } else {
      try { new Notification(titulo, opciones); } catch (e) { /* ignore */ }
    }
  }
}

function reproducirSonidoAlerta() {
  if (typeof prefsNotificaciones !== 'undefined' && !prefsNotificaciones.sonido) return;
  try {
    var context = new (window.AudioContext || window.webkitAudioContext)();
    var osc = context.createOscillator();
    var gain = context.createGain();
    
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, context.currentTime); // Nota D5 (Tono limpio de chat)
    
    gain.gain.setValueAtTime(0.1, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, context.currentTime + 0.15);
    
    osc.connect(gain);
    gain.connect(context.destination);
    
    osc.start();
    osc.stop(context.currentTime + 0.15);
  } catch (e) {
    console.warn('La política de interacción del navegador bloqueó el audio inicial:', e);
  }
}

function urlBase64ToUint8Array(base64String) {
  var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  var raw = atob(base64);
  var output = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; ++i) output[i] = raw.charCodeAt(i);
  return output;
}

async function registrarPushSubscription() {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      console.warn('Push no soportado en este navegador.');
      return null;
    }
    if (!VAPID_PUBLIC_KEY || VAPID_PUBLIC_KEY === 'REEMPLAZA_CON_TU_VAPID_PUBLIC_KEY') {
      console.warn('VAPID_PUBLIC_KEY no configurada. Configúrala en js/notifications.js');
      return null;
    }

    var permiso = await Notification.requestPermission();
    if (permiso !== 'granted') return null;

    var reg = await navigator.serviceWorker.ready;
    var sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
      });
    }

    // Guardar en Supabase (tabla push_subscriptions)
    if (typeof clienteSupabase !== 'undefined' && clienteSupabase) {
      var pin = (typeof miPIN !== 'undefined' && miPIN) ? miPIN : localStorage.getItem('kerix_mi_pin');
      if (pin) {
        var payload = {
          pin: pin,
          endpoint: sub.endpoint,
          subscription: sub.toJSON(),
          user_agent: navigator.userAgent
        };
        // upsert por endpoint
        var { error } = await clienteSupabase.from('push_subscriptions').upsert(payload, { onConflict: 'endpoint' });
        if (error) console.error('Error guardando suscripción push:', error);
        else console.log('✅ Suscripción push registrada.');
      }
    }
    return sub;
  } catch (e) {
    console.error('Error registrando push:', e);
    return null;
  }
}

async function desactivarPushSubscription() {
  try {
    if (!('serviceWorker' in navigator)) return;
    var reg = await navigator.serviceWorker.ready;
    var sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    var endpoint = sub.endpoint;
    await sub.unsubscribe();
    if (typeof clienteSupabase !== 'undefined' && clienteSupabase) {
      await clienteSupabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
    }
    console.log('🔕 Suscripción push eliminada.');
  } catch (e) {
    console.error('Error desactivando push:', e);
  }
}

window.addEventListener('DOMContentLoaded', function() {
  solicitarPermisoNotificaciones();
});

// Exposición global
window.solicitarPermisoNotificaciones = solicitarPermisoNotificaciones;
window.dispararNotificacionVisual = dispararNotificacionVisual;
window.reproducirSonidoAlerta = reproducirSonidoAlerta;
window.registrarPushSubscription = registrarPushSubscription;
window.desactivarPushSubscription = desactivarPushSubscription;

console.log('🔔 Módulo notifications.js cargado correctamente.');
