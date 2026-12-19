/**
 * js/event-listeners.js
 * Vinculación centralizada de eventos del DOM compatible con CSP.
 */

window.addEventListener('DOMContentLoaded', function() {
  console.log('🎯 Vinculando todos los listeners del mapa de menús Kerix...');

  // --- MENU HEADER Y SOBREPOSICIONES ---
  var btnAbrirMenu = document.getElementById('btnAbrirMenu');
  if (btnAbrirMenu) {
    btnAbrirMenu.addEventListener('click', function() {
      if (typeof window.abrirMenu === 'function') window.abrirMenu();
    });
  }

  var menuOverlay = document.getElementById('menuOverlay');
  if (menuOverlay) {
    menuOverlay.addEventListener('click', function() {
      if (typeof window.cerrarMenu === 'function') window.cerrarMenu();
    });
  }

  // --- NAVEGACIÓN DE VISTAS ---
  var tabChats = document.getElementById('tabChats');
  if (tabChats) {
    tabChats.addEventListener('click', function() {
      if (typeof window.cambiarTab === 'function') window.cambiarTab('chats');
    });
  }

  var tabContactos = document.getElementById('tabContactos');
  if (tabContactos) {
    tabContactos.addEventListener('click', function() {
      if (typeof window.cambiarTab === 'function') window.cambiarTab('contactos');
    });
  }

  var tabAjustes = document.getElementById('tabAjustes');
  if (tabAjustes) {
    tabAjustes.addEventListener('click', function() {
      if (typeof window.cambiarTab === 'function') window.cambiarTab('ajustes');
    });
  }

  // --- CONTROLES DE LA SALA DE CHAT ---
  var btnCerrarChat = document.getElementById('btnCerrarChat');
  if (btnCerrarChat) {
    btnCerrarChat.addEventListener('click', function() {
      if (typeof window.cerrarChat === 'function') window.cerrarChat();
    });
  }

  var btnEnviar = document.getElementById('btnEnviar');
  if (btnEnviar) {
    btnEnviar.addEventListener('click', function() {
      if (typeof window.enviarMensaje === 'function') window.enviarMensaje();
    });
  }

  var nuevoMensajeInput = document.getElementById('nuevoMensaje');
  if (nuevoMensajeInput) {
    nuevoMensajeInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (typeof window.enviarMensaje === 'function') window.enviarMensaje();
      }
    });
  }

  // --- MODAL AGREGAR CONTACTOS ---
  var fabAgregar = document.getElementById('fabAgregar');
  if (fabAgregar) {
    fabAgregar.addEventListener('click', function() {
      if (typeof window.mostrarModalAgregar === 'function') window.mostrarModalAgregar();
    });
  }

  var btnCerrarModalAgregar = document.getElementById('btnCerrarModalAgregar');
  if (btnCerrarModalAgregar) {
    btnCerrarModalAgregar.addEventListener('click', function() {
      if (typeof window.cerrarModalAgregar === 'function') window.cerrarModalAgregar();
    });
  }

  
  var btnMostrarMiQR = document.getElementById('btnMostrarMiQR');
  if (btnMostrarMiQR) btnMostrarMiQR.addEventListener('click', function() { if (typeof window.mostrarMiQR === 'function') window.mostrarMiQR(); });
  var btnEscanearQR = document.getElementById('btnEscanearQR');
  if (btnEscanearQR) btnEscanearQR.addEventListener('click', function() { if (typeof window.iniciarEscaneoQR === 'function') window.iniciarEscaneoQR(); });
  var btnCerrarMiQR = document.getElementById('btnCerrarMiQR');
  if (btnCerrarMiQR) btnCerrarMiQR.addEventListener('click', function() { if (typeof window.cerrarMiQR === 'function') window.cerrarMiQR(); });
  var btnCerrarEscanearQR = document.getElementById('btnCerrarEscanearQR');
  if (btnCerrarEscanearQR) btnCerrarEscanearQR.addEventListener('click', function() { if (typeof window.cerrarEscaneoQR === 'function') window.cerrarEscaneoQR(); });
var btnAgregarContacto = document.getElementById('btnAgregarContacto');
  if (btnAgregarContacto) {
    btnAgregarContacto.addEventListener('click', function() {
      if (typeof window.agregarContacto === 'function') window.agregarContacto();
    });
  }

  // --- LLAMADAS Y VIDEOLLAMADAS E2EE ---
  var btnLlamadaVoz = document.getElementById('btnLlamadaVoz');
  if (btnLlamadaVoz) {
    btnLlamadaVoz.addEventListener('click', function() {
      if (!contactoActual) {
        if (typeof window.customAlert === 'function') window.customAlert('Selecciona un contacto primero.');
        return;
      }
      if (typeof window.iniciarLlamadaWebRTC === 'function') {
        window.iniciarLlamadaWebRTC(contactoActual, false);
      }
    });
  }

  var btnLlamadaVideo = document.getElementById('btnLlamadaVideo');
  if (btnLlamadaVideo) {
    btnLlamadaVideo.addEventListener('click', function() {
      if (!contactoActual) {
        if (typeof window.customAlert === 'function') window.customAlert('Selecciona un contacto primero.');
        return;
      }
      if (typeof window.iniciarLlamadaWebRTC === 'function') {
        window.iniciarLlamadaWebRTC(contactoActual, true);
      }
    });
  }

  // --- ENLACES DEL PANEL LATERAL DE AJUSTES ---
  var btnCopiarPIN = document.getElementById('btnCopiarPIN');
  if (btnCopiarPIN) {
    btnCopiarPIN.addEventListener('click', function() {
      if (typeof window.copiarPIN === 'function') window.copiarPIN();
    });
  }

  var btnBackup = document.getElementById('btnBackup');
  if (btnBackup) {
    btnBackup.addEventListener('click', function() {
      if (typeof window.exportarConfiguracion === 'function') window.exportarConfiguracion();
    });
  }

  // Búsqueda de ítems genéricos del menú
  var menuItems = document.querySelectorAll('.menu-item');
  menuItems.forEach(function(item) {
    if (item.innerText.includes('Ajustes Generales')) {
      item.addEventListener('click', function() {
        if (typeof window.cambiarTab === 'function') window.cambiarTab('ajustes');
        if (typeof window.cerrarMenu === 'function') window.cerrarMenu();
      });
    }
    if (item.classList.contains('danger') || item.innerText.includes('Reset')) {
      item.addEventListener('click', function() {
        if (typeof window.resetEmergenciaCompleto === 'function') window.resetEmergenciaCompleto();
      });
    }
    if (item.innerText.includes('Cambiar PIN')) {
      item.addEventListener('click', function() {
        if (typeof window.cambiarPIN === 'function') window.cambiarPIN();
      });
    }
    if (item.innerText.includes('Seguridad')) {
      item.addEventListener('click', function() {
        if (typeof window.verificarSeguridadEntorno === 'function') window.verificarSeguridadEntorno();
        var estado = document.getElementById('estadoSeguridadPanel');
        var msg = estado ? estado.innerText : 'Estado de seguridad no disponible.';
        if (typeof window.customAlert === 'function') window.customAlert(msg, '🛡️');
      });
    }
    if (item.innerText.includes('Notificaciones')) {
      item.addEventListener('click', async function() {
        try {
          if (typeof window.solicitarPermisoNotificaciones === 'function') {
            await window.solicitarPermisoNotificaciones();
          }
          if (typeof window.registrarPushSubscription === 'function') {
            var sub = await window.registrarPushSubscription();
            if (sub) {
              if (typeof window.customAlert === 'function') window.customAlert('🔔 Notificaciones y Push activados correctamente.');
            } else {
              if (typeof window.customAlert === 'function') window.customAlert('🔔 Notificaciones activadas. (Push no configurado: falta VAPID_PUBLIC_KEY o soporte del navegador).');
            }
          }
        } catch (e) {
          if (typeof window.customAlert === 'function') window.customAlert('❌ No se pudo activar notificaciones/push.');
        }
      });
    }
  });

  // --- BOTONES DE DESBLOQUEO DE PANTALLA ---
  var btnDesbloquear = document.getElementById('btnDesbloquear');
  if (btnDesbloquear) {
    btnDesbloquear.addEventListener('click', function() {
      if (typeof window.desbloquearApp === 'function') window.desbloquearApp();
    });
  }

  var btnReset = document.getElementById('btnReset');
  if (btnReset) {
    btnReset.addEventListener('click', function() {
      if (typeof window.resetEmergenciaCompleto === 'function') window.resetEmergenciaCompleto();
    });
  }

  var pinAccesoInput = document.getElementById('pinAccesoInput');
  if (pinAccesoInput) {
    pinAccesoInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') {
        if (typeof window.desbloquearApp === 'function') window.desbloquearApp();
      }
    });
  }

  // --- PIN DE ACCESO: configurar / recuperar ---
  var btnConfigPIN = document.getElementById('btnConfigPIN');
  if (btnConfigPIN) {
    btnConfigPIN.addEventListener('click', function() {
      if (typeof window.configurarNuevoPIN === 'function') window.configurarNuevoPIN();
    });
  }
  var btnRecuperar = document.getElementById('btnRecuperar');
  if (btnRecuperar) {
    btnRecuperar.addEventListener('click', function() {
      if (typeof window.recuperarPIN === 'function') window.recuperarPIN();
    });
  }

  // --- Modo Privado ---
  // El listener se registra en inicializarPreferencias() (app.js) para evitar duplicados.

  // --- Modal de opciones del chat ---
  var btnOpcionesChat = document.getElementById('btnOpcionesChat');
  if (btnOpcionesChat) {
    btnOpcionesChat.addEventListener('click', function() {
      if (typeof window.abrirOpcionesChat === 'function') window.abrirOpcionesChat();
    });
  }
  var btnCerrarModalOpcionesChat = document.getElementById('btnCerrarModalOpcionesChat');
  if (btnCerrarModalOpcionesChat) {
    btnCerrarModalOpcionesChat.addEventListener('click', function() {
      if (typeof window.cerrarModalOpcionesChat === 'function') window.cerrarModalOpcionesChat();
    });
  }
  var btnEditarAlias = document.getElementById('btnEditarAlias');
  if (btnEditarAlias) {
    btnEditarAlias.addEventListener('click', function() {
      if (typeof window.cerrarModalOpcionesChat === 'function') window.cerrarModalOpcionesChat();
      if (typeof window.editarAliasContacto === 'function') window.editarAliasContacto();
    });
  }
  var btnLimpiarChat = document.getElementById('btnLimpiarChat');
  if (btnLimpiarChat) {
    btnLimpiarChat.addEventListener('click', function() {
      if (typeof window.cerrarModalOpcionesChat === 'function') window.cerrarModalOpcionesChat();
      if (typeof window.limpiarChatActual === 'function') window.limpiarChatActual();
    });
  }
  var btnBloquearPIN = document.getElementById('btnBloquearPIN');
  if (btnBloquearPIN) {
    btnBloquearPIN.addEventListener('click', function() {
      if (typeof window.cerrarModalOpcionesChat === 'function') window.cerrarModalOpcionesChat();
      if (typeof window.bloquearContactoActual === 'function') window.bloquearContactoActual();
    });
  }
  var btnEliminarContacto = document.getElementById('btnEliminarContacto');
  if (btnEliminarContacto) {
    btnEliminarContacto.addEventListener('click', function() {
      if (typeof window.cerrarModalOpcionesChat === 'function') window.cerrarModalOpcionesChat();
      if (typeof window.eliminarContactoActual === 'function') window.eliminarContactoActual();
    });
  }

  // --- Adjuntos de archivos ---
  var btnAdjuntar = document.getElementById('btnAdjuntar');
  if (btnAdjuntar) {
    btnAdjuntar.addEventListener('click', function() {
      var input = document.getElementById('archivoInput');
      if (input) input.click();
    });
  }
  var archivoInput = document.getElementById('archivoInput');
  if (archivoInput) {
    archivoInput.addEventListener('change', function() {
      if (typeof window.mostrarArchivoAdjunto === 'function') window.mostrarArchivoAdjunto(archivoInput.files);
    });
  }

  // --- Controles de llamada: silenciar y cámara ---
  var btnSilenciar = document.getElementById('btnSilenciar');
  if (btnSilenciar) {
    btnSilenciar.addEventListener('click', function() {
      if (typeof window.silenciarLlamada === 'function') window.silenciarLlamada();
    });
  }
  var btnCamara = document.getElementById('btnCamara');
  if (btnCamara) {
    btnCamara.addEventListener('click', function() {
      if (typeof window.alternarCamaraLlamada === 'function') window.alternarCamaraLlamada();
    });
  }

  // --- Cargar más mensajes (paginación) ---
  var btnCargarMas = document.getElementById('btnCargarMas');
  if (btnCargarMas) {
    btnCargarMas.addEventListener('click', function() {
      if (typeof window.cargarHistorial === 'function' && window.contactoActual) {
        window.cargarHistorial(window.contactoActual, { cargarMas: true });
      }
    });
  }
});
