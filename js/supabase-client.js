/**
 * js/supabase-client.js
 * Conexión, inicialización y gestión de canales Realtime con Supabase.
 * Alineado estrictamente con tus esquemas de producción reales.
 */

var clienteSupabase = null;
var canalesRealtime = {};
var canalesSuscritos = {};

// Devuelve el PIN de acceso actual (miPIN si está definido, si no el almacenado).
function pinActual() {
  if (typeof miPIN !== 'undefined' && miPIN) return miPIN;
  return localStorage.getItem('kerix_mi_pin') || '';
}

function inicializarSupabase() {
  if (clienteSupabase) return;
  if (typeof supabase === 'undefined') {
    console.error('❌ La librería global de Supabase no está cargada.');
    return;
  }
  clienteSupabase = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  console.log('📡 Cliente Supabase sincronizado con el esquema de producción.');
}

// Devuelve el canal Realtime para un PIN, creándolo si no existe.
function obtenerCanalRealtime(pin) {
  if (!pin) return null;
  if (!clienteSupabase) inicializarSupabase();
  if (!clienteSupabase) return null;
  if (!canalesRealtime[pin]) {
    canalesRealtime[pin] = clienteSupabase.channel('kerix_room_' + pin, {
      config: { broadcast: { self: false } }
    });
  }
  return canalesRealtime[pin];
}

// Suscribe un canal y resuelve cuando está conectado.
function suscribirCanalRealtime(pin) {
  if (canalesSuscritos[pin]) return Promise.resolve();
  canalesSuscritos[pin] = true;
  var canal = obtenerCanalRealtime(pin);
  if (!canal) return Promise.resolve();
  return new Promise(function(resolve) {
    canal.subscribe(function(status) {
      if (status === 'SUBSCRIBED') resolve();
    });
  });
}

function conectarCanalRealtime() {
  if (!clienteSupabase) inicializarSupabase();
  if (!clienteSupabase) return;
  var pinCanal = pinActual();
  if (!pinCanal) return;

  var canal = obtenerCanalRealtime(pinCanal);

  canal
    .on('broadcast', { event: 'nuevo-mensaje' }, function(response) {
      if (response.payload && response.payload.pin_destinatario === pinActual()) {
        if (typeof window.procesarMensajeEntrante === 'function') {
          window.procesarMensajeEntrante(response.payload);
        }
      }
    })
    .on('broadcast', { event: 'llamada-oferta' }, function(response) {
      if (response.payload && response.payload.para === pinActual()) {
        if (typeof window.procesarOfertaLlamada === 'function') {
          window.procesarOfertaLlamada(response.payload);
        }
      }
    })
    .on('broadcast', { event: 'llamada-respuesta' }, function(response) {
      if (response.payload && response.payload.para === pinActual()) {
        if (typeof window.procesarRespuestaLlamada === 'function') {
          window.procesarRespuestaLlamada(response.payload);
        }
      }
    })
    .on('broadcast', { event: 'ice-candidate' }, function(response) {
      if (response.payload && response.payload.para === pinActual()) {
        if (typeof window.procesarIceCandidate === 'function') {
          window.procesarIceCandidate(response.payload);
        }
      }
    })
    .on('broadcast', { event: 'contact-request' }, function(response) {
      if (response.payload && response.payload.para === pinActual()) {
        if (typeof window.procesarSolicitudContacto === 'function') {
          window.procesarSolicitudContacto(response.payload);
        }
      }
    })
    .on('broadcast', { event: 'llamada-fin' }, function(response) {
      if (response.payload && response.payload.para === pinActual()) {
        if (typeof window.procesarFinLlamada === 'function') {
          window.procesarFinLlamada(response.payload);
        }
      }
    });

  if (!canalesSuscritos[pinCanal]) {
    suscribirCanalRealtime(pinCanal).then(function() {
      console.log('✅ Canal Realtime Kerix conectado.');
    });
  }
}

var SupabaseMensajes = {
  enviarMensajePayload: async function(mensajeObj) {
    if (!clienteSupabase) inicializarSupabase();
    if (!clienteSupabase) throw new Error('Cliente Supabase no inicializado');
    // Solo pedimos el id (menos tráfico que devolver la fila completa)
    var { data, error } = await clienteSupabase.from('mensajes').insert([mensajeObj]).select('id');
    if (error) throw error;

    if (clienteSupabase && mensajeObj.pin_destinatario) {
      var destino = mensajeObj.pin_destinatario;
      var canalDestino = obtenerCanalRealtime(destino);
      if (canalDestino) {
        // Para realtime enviamos el payload mínimo necesario (sin duplicados)
        var payloadRealtime = Object.assign({}, mensajeObj);
        if (data && data[0] && data[0].id) payloadRealtime.id = data[0].id;
        var enviar = function() { canalDestino.send({ type: 'broadcast', event: 'nuevo-mensaje', payload: payloadRealtime }); };
        if (canalesSuscritos[destino]) {
          enviar();
        } else {
          suscribirCanalRealtime(destino).then(enviar);
        }
      }
    }
    return data;
  },

  descargarHistorial: async function(miPin, contactoPin, opciones) {
    if (!clienteSupabase) inicializarSupabase();
    if (!miPin || !contactoPin) return [];
    opciones = opciones || {};
    var limite = parseInt(opciones.limite, 10) || 30;
    var antesDe = opciones.antesDe || null;   // cursor para paginar hacia atrás
    var despuesDe = opciones.despuesDe || null; // cursor para sync incremental

    var q = clienteSupabase
      .from('mensajes')
      .select('id,pin_remitente,pin_destinatario,mensaje_cifrado,tipo_mensaje,enviado_en')
      .or('and(pin_remitente.eq.' + miPin + ',pin_destinatario.eq.' + contactoPin + '),and(pin_remitente.eq.' + contactoPin + ',pin_destinatario.eq.' + miPin + ')');

    if (despuesDe) {
      // incremental: solo mensajes nuevos
      q = q.gt('enviado_en', despuesDe).order('enviado_en', { ascending: true }).limit(limite);
    } else if (antesDe) {
      // paginación hacia atrás: mensajes anteriores al cursor
      q = q.lt('enviado_en', antesDe).order('enviado_en', { ascending: false }).limit(limite);
    } else {
      // carga inicial: últimos N
      q = q.order('enviado_en', { ascending: false }).limit(limite);
    }

    var { data, error } = await q;
    if (error) throw error;
    data = data || [];
    // Normalizar a orden ascendente para render
    data.sort(function(a,b){ return String(a.enviado_en||'').localeCompare(String(b.enviado_en||'')); });
    return data;
  }
};

var SupabaseUsuarios = {
  obtenerUsuario: async function(pin) {
    if (!clienteSupabase) inicializarSupabase();
    var { data, error } = await clienteSupabase.from('usuarios').select('*').eq('pin', pin).maybeSingle();
    if (error) throw error;
    return data;
  }
};

window.inicializarSupabase = inicializarSupabase;
window.conectarCanalRealtime = conectarCanalRealtime;
window.SupabaseMensajes = SupabaseMensajes;
window.SupabaseUsuarios = SupabaseUsuarios;
