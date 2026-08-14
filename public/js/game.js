(() => {
  'use strict';

  const API = '/api/game';
  const LS_PARTIDA = 'millonario-ins:partida';
  const LS_RANKING = 'millonario-ins:ranking-local';

  let state = null;       // último payload del servidor (incluye el token firmado)
  let respondiendo = false;

  const $ = (sel) => document.querySelector(sel);
  const screens = {
    start: $('#screen-start'),
    ranking: $('#screen-ranking'),
    game: $('#screen-game'),
    end: $('#screen-end')
  };

  function showScreen(name) {
    Object.values(screens).forEach(s => s.classList.remove('active'));
    screens[name].classList.add('active');
    window.scrollTo(0, 0);
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  async function api(path, body = {}) {
    const res = await fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error de red');
    return data;
  }

  // ---------- Persistencia local de la partida en curso ----------
  function guardarPartidaLocal() {
    try {
      if (state && state.status === 'playing') {
        localStorage.setItem(LS_PARTIDA, state.token);
      } else {
        localStorage.removeItem(LS_PARTIDA);
      }
    } catch { /* almacenamiento no disponible */ }
  }

  function tokenGuardado() {
    try { return localStorage.getItem(LS_PARTIDA); } catch { return null; }
  }

  // ---------- Ranking local (respaldo cuando no hay ranking global) ----------
  function guardarEnRankingLocal() {
    try {
      const lista = JSON.parse(localStorage.getItem(LS_RANKING) || '[]');
      lista.push({
        player_name: state.playerName,
        prize_won: state.prizeWon,
        status: state.status,
        level_reached: state.currentLevel,
        created_at: new Date().toISOString()
      });
      const valor = s => Number(String(s).replace(/[^\d]/g, '')) || 0;
      lista.sort((a, b) => valor(b.prize_won) - valor(a.prize_won));
      localStorage.setItem(LS_RANKING, JSON.stringify(lista.slice(0, 20)));
    } catch { /* ignorar */ }
  }

  function leerRankingLocal() {
    try { return JSON.parse(localStorage.getItem(LS_RANKING) || '[]'); } catch { return []; }
  }

  // ---------- Inicio de partida ----------
  $('#form-start').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre = $('#input-nombre').value.trim() || 'Jugador';
    try {
      state = await api('/start', { playerName: nombre });
      respondiendo = false;
      guardarPartidaLocal();
      renderGame();
      showScreen('game');
    } catch (err) {
      alert('No se pudo iniciar la partida: ' + err.message);
    }
  });

  // Continuar una partida guardada
  $('#btn-continuar').addEventListener('click', async () => {
    const token = tokenGuardado();
    if (!token) return;
    try {
      state = await api('/state', { token });
      if (state.status !== 'playing') { localStorage.removeItem(LS_PARTIDA); return; }
      respondiendo = false;
      renderGame();
      showScreen('game');
    } catch {
      localStorage.removeItem(LS_PARTIDA);
      $('#btn-continuar').classList.add('hidden');
      alert('La partida guardada ya no es válida.');
    }
  });

  // ---------- Ranking ----------
  async function cargarRanking() {
    const tbody = $('#tabla-ranking tbody');
    const scope = $('#ranking-scope');
    tbody.innerHTML = '<tr><td colspan="4">Cargando...</td></tr>';

    let filas = [];
    let global = false;
    try {
      const res = await fetch('/api/ranking');
      const data = await res.json();
      filas = data.ranking || [];
      global = !!data.global;
    } catch { /* sin conexión: se usa el local */ }

    if (!global) {
      const locales = leerRankingLocal();
      if (locales.length) filas = locales;
    }

    scope.textContent = global
      ? '🌍 Ranking global de todos los jugadores'
      : '📱 Ranking guardado en este dispositivo';

    if (!filas.length) {
      tbody.innerHTML = '<tr><td colspan="4">Todavía no hay partidas registradas.</td></tr>';
      return;
    }

    const etiquetas = { won: '🏆 Millonario', lost: '❌ Falló', quit: '🚪 Se retiró' };
    tbody.innerHTML = filas.map((r, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${escapeHtml(r.player_name)}</td>
        <td class="celda-premio">${escapeHtml(r.prize_won)}</td>
        <td>${etiquetas[r.status] || r.status}</td>
      </tr>
    `).join('');
  }

  $('#btn-ver-ranking').addEventListener('click', () => { cargarRanking(); showScreen('ranking'); });
  $('#btn-ver-ranking-2').addEventListener('click', () => { cargarRanking(); showScreen('ranking'); });
  $('#btn-volver-inicio').addEventListener('click', () => showScreen('start'));

  // ---------- Render del juego ----------
  function renderGame() {
    $('#jugador-nombre').textContent = state.playerName;
    $('#nivel-actual').textContent = `${state.currentLevel}/${state.totalNiveles}`;

    $('#joker-fifty').disabled = !state.jokers.fifty;
    $('#joker-public').disabled = !state.jokers.public;
    $('#joker-phone').disabled = !state.jokers.phone;

    $('#public-result').classList.add('hidden');
    $('#phone-result').classList.add('hidden');

    const q = state.question;
    $('#meta-categoria').textContent = q.categoria;
    $('#meta-dificultad').textContent = q.dificultad;
    $('#meta-premio').textContent = state.escalera[state.currentLevel - 1];
    $('#pregunta-texto').textContent = q.pregunta;

    const cont = $('#opciones');
    cont.innerHTML = '';
    const letras = ['A', 'B', 'C', 'D'];
    q.opciones.forEach((texto, i) => {
      const btn = document.createElement('button');
      btn.className = 'opcion-btn';
      btn.dataset.index = i;
      btn.innerHTML = `<span class="opcion-letra">${letras[i]}</span><span>${escapeHtml(texto)}</span>`;
      btn.addEventListener('click', () => responder(i));
      cont.appendChild(btn);
    });

    renderLadder();
    guardarPartidaLocal();
  }

  function renderLadder() {
    const list = $('#ladder-list');
    list.innerHTML = '';
    // Se pinta de mayor a menor premio, como en el programa
    for (let nivel = state.totalNiveles; nivel >= 1; nivel--) {
      const li = document.createElement('li');
      if (state.nivelesSeguro.includes(nivel)) li.classList.add('seguro');
      if (nivel === state.currentLevel && state.status === 'playing') li.classList.add('actual');
      else if (nivel < state.currentLevel) li.classList.add('superado');
      li.innerHTML = `<span>${nivel}</span><span>${state.escalera[nivel - 1]}</span>`;
      list.appendChild(li);
    }
  }

  // ---------- Responder ----------
  async function responder(indice) {
    if (respondiendo || state.status !== 'playing') return;
    respondiendo = true;

    const botones = document.querySelectorAll('.opcion-btn');
    botones.forEach(b => b.disabled = true);
    botones[indice].classList.add('seleccionada');

    try {
      await sleep(600); // pequeño suspense antes de revelar

      const data = await api('/answer', { token: state.token, opcion: indice });
      const { correcto, respuestaCorrectaIndex, explicacion } = data.ultimaRespuesta;

      botones[indice].classList.remove('seleccionada');
      botones[indice].classList.add(correcto ? 'correcta' : 'incorrecta');
      if (!correcto) botones[respuestaCorrectaIndex].classList.add('correcta');

      await sleep(1700);

      state = data;
      respondiendo = false;
      guardarPartidaLocal();

      if (state.status === 'playing') {
        renderGame();
      } else {
        guardarEnRankingLocal();
        mostrarFin(explicacion);
      }
    } catch (err) {
      alert('Error al enviar la respuesta: ' + err.message);
      respondiendo = false;
      botones.forEach(b => {
        b.disabled = false;
        b.classList.remove('seleccionada');
      });
    }
  }

  // ---------- Retirarse ----------
  $('#btn-quit').addEventListener('click', async () => {
    if (!state || state.status !== 'playing') return;
    if (!confirm('¿Seguro que quieres retirarte con el premio actual?')) return;
    try {
      state = await api('/quit', { token: state.token });
      guardarPartidaLocal();
      guardarEnRankingLocal();
      mostrarFin(null);
    } catch (err) {
      alert('Error: ' + err.message);
    }
  });

  // ---------- Fin de partida ----------
  function mostrarFin(explicacion) {
    const titulo = $('#end-title');
    const msg = $('#end-message');
    const box = $('#end-explicacion');

    if (state.status === 'won') {
      titulo.textContent = '🏆 ¡Eres Millonario de la Instrumentación!';
      msg.textContent = 'Has respondido correctamente las 15 preguntas. Enhorabuena, nivel experto.';
    } else if (state.status === 'lost') {
      titulo.textContent = '❌ Respuesta incorrecta';
      msg.textContent = 'La partida termina aquí, pero te llevas el premio garantizado.';
    } else {
      titulo.textContent = '🚪 Te has retirado';
      msg.textContent = 'Buena decisión: te llevas el premio acumulado.';
    }

    $('#end-prize').textContent = state.prizeWon;

    if (explicacion) {
      box.classList.remove('hidden');
      box.textContent = '💡 ' + explicacion;
    } else {
      box.classList.add('hidden');
    }

    showScreen('end');
  }

  $('#btn-jugar-otra-vez').addEventListener('click', () => {
    $('#input-nombre').value = state ? state.playerName : '';
    $('#btn-continuar').classList.add('hidden');
    showScreen('start');
  });

  // ---------- Comodines ----------
  $('#joker-fifty').addEventListener('click', async () => {
    if (!state || state.status !== 'playing' || !state.jokers.fifty) return;
    try {
      const data = await api('/joker/fifty', { token: state.token });
      data.eliminarOpciones.forEach(i => {
        const btn = document.querySelector(`.opcion-btn[data-index="${i}"]`);
        if (btn) { btn.classList.add('eliminada'); btn.disabled = true; }
      });
      state.token = data.token;
      state.jokers = data.jokers;
      $('#joker-fifty').disabled = true;
      guardarPartidaLocal();
    } catch (err) { alert(err.message); }
  });

  $('#joker-public').addEventListener('click', async () => {
    if (!state || state.status !== 'playing' || !state.jokers.public) return;
    try {
      const data = await api('/joker/public', { token: state.token });
      const letras = ['A', 'B', 'C', 'D'];
      const box = $('#public-result');
      box.classList.remove('hidden');
      box.innerHTML = '<strong>👥 Opinión del público</strong><div class="public-bars">' +
        data.porcentajes.map((p, i) => `
          <div class="public-bar-row">
            <span class="public-bar-letra">${letras[i]}</span>
            <div class="public-bar-track"><div class="public-bar-fill" style="width:${p}%"></div></div>
            <span class="public-bar-pct">${p}%</span>
          </div>
        `).join('') + '</div>';
      state.token = data.token;
      state.jokers = data.jokers;
      $('#joker-public').disabled = true;
      guardarPartidaLocal();
    } catch (err) { alert(err.message); }
  });

  $('#joker-phone').addEventListener('click', async () => {
    if (!state || state.status !== 'playing' || !state.jokers.phone) return;
    try {
      const data = await api('/joker/phone', { token: state.token });
      const box = $('#phone-result');
      box.classList.remove('hidden');
      box.innerHTML = `<strong>📞 Experto en instrumentación</strong>
        <p>«${escapeHtml(data.mensaje)}»</p>
        <p class="confianza">Confianza: ${data.confianza}%</p>`;
      const btn = document.querySelector(`.opcion-btn[data-index="${data.sugerencia}"]`);
      if (btn) btn.classList.add('sugerida');
      state.token = data.token;
      state.jokers = data.jokers;
      $('#joker-phone').disabled = true;
      guardarPartidaLocal();
    } catch (err) { alert(err.message); }
  });

  // ---------- Escalera plegable en móvil ----------
  $('#btn-toggle-ladder').addEventListener('click', () => {
    $('#ladder-panel').classList.toggle('visible-movil');
  });

  // ---------- Instalación de la PWA ----------
  let promptInstalacion = null;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    promptInstalacion = e;
    $('#btn-instalar').classList.remove('hidden');
  });

  $('#btn-instalar').addEventListener('click', async () => {
    if (!promptInstalacion) return;
    promptInstalacion.prompt();
    await promptInstalacion.userChoice;
    promptInstalacion = null;
    $('#btn-instalar').classList.add('hidden');
  });

  // iOS no soporta beforeinstallprompt: se muestra la instrucción manual
  function pistaInstalacionIOS() {
    const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const yaInstalada = window.navigator.standalone === true ||
      window.matchMedia('(display-mode: standalone)').matches;
    if (esIOS && !yaInstalada) {
      $('#install-text').textContent = 'pulsa Compartir ⬆️ y luego "Añadir a pantalla de inicio".';
      $('#install-hint').classList.remove('hidden');
    }
  }

  // ---------- Arranque ----------
  function init() {
    if (tokenGuardado()) $('#btn-continuar').classList.remove('hidden');
    pistaInstalacionIOS();

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(err => {
          console.warn('No se pudo registrar el service worker:', err);
        });
      });
    }
  }

  init();
})();
