/* Clube de Jazz do Café com Letras — interações do site (JavaScript puro, sem dependências).
   1. Slideshow da abertura da Home
   2. Filtro por estilo na Agenda
   3. Abas Cozinha / Bar no Cardápio
   4. Envio dos formulários para /api/forms (Cloudflare Pages Function)
   5. Botão "Compartilhar" das páginas de show
   6. Menu em tela cheia no celular
   7. Cabeçalho responsivo ao scroll */
(function () {
  'use strict';

  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var reduzir = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function topoInteligente() {
    var topo = document.querySelector('.topo');
    if (!topo) return;
    var cardapio = document.querySelector('.cardapio__nav');
    var hero = topo.classList.contains('topo--sobre') && document.querySelector('.abertura');
    var desktop = window.matchMedia('(min-width: 900px)');
    var hover = window.matchMedia('(hover: hover)');
    var tolerancia = 8;
    var referencia, anterior, quadro, repouso, fimAncora;
    var observador = hero && 'IntersectionObserver' in window ? new IntersectionObserver(rolar) : null;

    function posicao() { return Math.max(0, window.scrollY); }
    function dentroDoHero() { return hero && hero.getBoundingClientRect().bottom > 0; }
    function menuAberto() { return document.documentElement.hasAttribute('data-menu-aberto'); }
    function interagindo() {
      if (desktop.matches && !topo.classList.contains('topo--amigos')) return topo.matches(':hover, :focus-within') ||
        topo.querySelector('details[open], .nav [aria-expanded="true"]');
      if (desktop.matches) return topo.matches(':hover') ||
        topo.querySelector('.topo__in :focus, .amigos-nav :focus-visible, details[open], .nav [aria-expanded="true"]');
      return topo.querySelector(':focus-visible') || (hover.matches && topo.matches(':hover'));
    }
    function mostrar() {
      if (!fimAncora) clearTimeout(repouso);
      if (topo.dataset.topo === 'recolhido') topo.dataset.topo = 'visivel';
      referencia = posicao();
    }
    function atualizar() {
      quadro = undefined;
      if (menuAberto()) return;
      var atual = posicao();
      var descendo = atual > anterior;
      anterior = atual;
      if (fimAncora) {
        clearTimeout(repouso);
        repouso = setTimeout(encerrarAncora, 3500);
        return;
      }
      if (dentroDoHero()) {
        if (topo.dataset.topo !== 'hero') {
          clearTimeout(repouso);
          topo.dataset.topo = 'hero';
        }
        referencia = atual;
        return;
      }
      if (topo.dataset.topo === 'hero') {
        // Aplica a posição fixa e o fundo em conjunto, sem animar a troca de contexto.
        topo.setAttribute('data-topo-trocando', '');
        topo.dataset.topo = descendo && !interagindo() ? 'recolhido' : 'visivel';
        topo.getBoundingClientRect();
        topo.removeAttribute('data-topo-trocando');
        referencia = atual;
      } else if (atual <= tolerancia || interagindo()) {
        mostrar();
        return;
      } else if (topo.dataset.topo === 'recolhido') {
        if (atual - referencia <= -tolerancia) {
          mostrar();
          return;
        }
        referencia = Math.max(referencia, atual);
        if (cardapio || topo.classList.contains('topo--amigos')) {
          clearTimeout(repouso);
          repouso = setTimeout(mostrar, 3500);
        }
      } else if (atual - referencia >= tolerancia) {
        topo.dataset.topo = 'recolhido';
        referencia = atual;
      } else {
        referencia = Math.min(referencia, atual);
        return;
      }
      if (topo.dataset.topo === 'recolhido') {
        clearTimeout(repouso);
        repouso = setTimeout(mostrar, 3500);
      }
    }
    function rolar() {
      if (!menuAberto() && quadro === undefined) quadro = requestAnimationFrame(atualizar);
    }
    function encerrarAncora() {
      var concluir = fimAncora;
      fimAncora = null;
      if (concluir) { mostrar(); concluir(); }
    }
    function configurar() {
      encerrarAncora();
      cancelAnimationFrame(quadro);
      quadro = undefined;
      clearTimeout(repouso);
      if (menuAberto()) { mostrar(); return; }
      referencia = anterior = posicao();
      topo.dataset.topo = dentroDoHero() ? 'hero' : 'visivel';
    }
    if (observador) observador.observe(hero);
    window.addEventListener('scroll', rolar, { passive: true });
    topo.addEventListener('pointerenter', function (e) {
      if (desktop.matches || e.pointerType === 'mouse') mostrar();
    }, { passive: true });
    topo.addEventListener('focusin', mostrar);
    document.addEventListener('menu:alterado', configurar);
    desktop.addEventListener('change', configurar);
    window.addEventListener('pageshow', function (e) { if (e.persisted) configurar(); });
    configurar();
    return {
      iniciarAncora: function (concluir) {
        encerrarAncora();
        mostrar();
        fimAncora = concluir;
        repouso = setTimeout(encerrarAncora, 3500);
      },
      encerrarAncora: encerrarAncora,
    };
  }

  /* 1. Menu do celular ------------------------------------------------- */
  function menu() {
    var folha = document.querySelector('#menu');
    var page = document.querySelector('#site-page');
    if (!folha) return;
    var raiz = document.documentElement;
    var abrir = document.querySelector('[data-menu-abrir]');
    var fecharBotao = folha.querySelector('[data-menu-fechar]');
    var conteudo = folha.querySelector('.folha__conteudo');
    var posicao, espera;
    function focaveis() { return $$('a[href], button:not([disabled])', folha); }

    function finalizarFechamento() {
      if (folha.hidden || folha.hasAttribute('data-aberto')) return;
      clearTimeout(espera);
      folha.hidden = true;
      if (page) page.inert = false;
      raiz.removeAttribute('data-menu-aberto');
      document.body.style.removeProperty('--menu-scroll');
      window.scrollTo({ top: posicao, behavior: 'instant' });
      document.dispatchEvent(new Event('menu:alterado'));
      abrir.focus({ preventScroll: true });
    }

    function fechar(imediato) {
      if (folha.hidden) return;
      folha.removeAttribute('data-aberto');
      folha.inert = true;
      abrir.setAttribute('aria-expanded', 'false');
      clearTimeout(espera);
      if (imediato === true || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        finalizarFechamento();
      } else {
        var tempo = getComputedStyle(folha).transitionDuration.split(',')[0].trim();
        var ms = parseFloat(tempo) * (tempo.endsWith('ms') ? 1 : 1000);
        espera = setTimeout(finalizarFechamento, ms + 50);
      }
    }

    function abre() {
      if (!folha.hidden) return;
      posicao = Math.max(0, window.scrollY);
      document.body.style.setProperty('--menu-scroll', -posicao + 'px');
      raiz.setAttribute('data-menu-aberto', '');
      folha.hidden = false;
      folha.inert = false;
      conteudo.scrollTop = 0;
      // Consolida a posição inicial inclusive nos navegadores sem starting-style.
      folha.getBoundingClientRect();
      folha.setAttribute('data-aberto', '');
      fecharBotao.focus({ preventScroll: true });
      if (page) page.inert = true;
      abrir.setAttribute('aria-expanded', 'true');
      document.dispatchEvent(new Event('menu:alterado'));
    }
    folha.addEventListener('transitionend', function (e) {
      if (e.target === folha && e.propertyName === 'transform') finalizarFechamento();
    });
    abrir.addEventListener('click', abre);
    fecharBotao.addEventListener('click', fechar);
    folha.addEventListener('click', function (e) {
      var link = e.target.closest('a');
      if (!link) return;
      var destino = new URL(link.href);
      var ancoraLocal = destino.origin === location.origin && destino.pathname === location.pathname &&
        destino.search === location.search && Boolean(destino.hash);
      fechar(ancoraLocal);
    });
    document.addEventListener('keydown', function (e) {
      if (!folha.hasAttribute('data-aberto')) return;
      if (e.key === 'Escape') { fechar(); return; }
      if (e.key === 'Tab') {
        var f = focaveis(); var primeiro = f[0]; var ultimo = f[f.length - 1];
        if (e.shiftKey && document.activeElement === primeiro) { ultimo.focus(); e.preventDefault(); }
        else if (!e.shiftKey && document.activeElement === ultimo) { primeiro.focus(); e.preventDefault(); }
      }
    });
    window.matchMedia('(min-width: 900px)').addEventListener('change', function (mq) { if (mq.matches) fechar(true); });
    window.addEventListener('pageshow', function (e) { if (e.persisted) fechar(true); });
  }

  /* 2. Abertura (troca de fotos) -------------------------------------- */
  function abertura() {
    var fotos = $$('.abertura__fotos [data-foto]');
    if (fotos.length < 2) return;
    var pontos = $$('[data-ponto]');
    var credito = document.querySelector('[data-credito]');
    var hero = fotos[0].closest('.abertura');
    var whatsapp = document.querySelector('.wa');
    var visivel = !('IntersectionObserver' in window);
    var alvo = 0, troca = 0, timer = null;
    async function mostra(n) {
      alvo = (n + fotos.length) % fotos.length;
      var id = ++troca;
      var atual = alvo;
      var foto = fotos[atual];
      if (foto.dataset.src) { foto.src = foto.dataset.src; foto.removeAttribute('data-src'); }
      if (foto.decode && (!foto.complete || !foto.naturalWidth)) {
        try { await foto.decode(); } catch { return; }
      }
      if (id !== troca) return;
      fotos.forEach(function (img, i) {
        img.classList.toggle('ativa', i === atual);
        img.setAttribute('aria-hidden', String(i !== atual));
      });
      pontos.forEach(function (b, i) { b.setAttribute('aria-pressed', i === atual ? 'true' : 'false'); });
      if (credito) credito.textContent = foto.getAttribute('data-credito-texto') || '';
    }
    function inicia() {
      para();
      if (!reduzir && visivel && !document.hidden) timer = setInterval(function () { mostra(alvo + 1); }, 7000);
    }
    function para() { if (timer) clearInterval(timer); timer = null; }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        var entry = entries[entries.length - 1];
        visivel = entry.isIntersecting;
        if (whatsapp) whatsapp.classList.toggle('wa--visivel', !visivel && entry.boundingClientRect.bottom <= 0);
        inicia();
      }).observe(hero);
    }
    pontos.forEach(function (b, i) { b.addEventListener('click', function () { mostra(i); inicia(); }); });
    document.addEventListener('visibilitychange', inicia);
    inicia();
  }

  /* 3. Filtro da agenda ------------------------------------------------ */
  function filtro() {
    var chips = $$('[data-filtro]');
    if (!chips.length) return;
    var itens = $$('.gig[data-cats]', document.querySelector('[data-agenda]'));
    var meses = $$('[data-mes]');
    var contador = document.querySelector('[data-contagem]');
    var vazio = document.querySelector('[data-filtro-vazio]');
    function aplica(k, animar) {
      var n = 0;
      itens.forEach(function (it) {
        var ok = k === 'todos' || (' ' + it.getAttribute('data-cats') + ' ').indexOf(' ' + k + ' ') >= 0;
        it.toggleAttribute('data-entrada', Boolean(animar && ok && it.hidden));
        it.hidden = !ok; if (ok) n++;
      });
      meses.forEach(function (m) { m.hidden = !m.querySelector('.gig:not([hidden])'); });
      chips.forEach(function (c) { c.setAttribute('aria-pressed', c.getAttribute('data-filtro') === k ? 'true' : 'false'); });
      if (contador) contador.textContent = n + (n === 1 ? ' show' : ' shows');
      if (vazio) vazio.hidden = n > 0;
    }
    chips.forEach(function (c) {
      c.addEventListener('click', function (event) {
        aplica(c.dataset.filtro, event.detail > 0);
        if (c.closest('[data-filtro-vazio]') && vazio.hidden) chips[0].focus();
      });
    });
    aplica('todos');
  }

  /* 4. Abas do cardápio ------------------------------------------------ */
  function initTabs(controleTopo) {
    var navigation = document.querySelector('.cardapio__nav');
    if (!navigation || !controleTopo) return;
    var topo = document.querySelector('.topo');
    var raiz = document.documentElement;
    var list = navigation.querySelector('[role="tablist"]');
    var tabs = $$('[data-tab]', list);
    var indices = $$('[data-indice]', navigation);
    var keyAtual, indice, categorias, secoes, observador, linha, ativo, destino;

    function destaca(link) {
      if (ativo === link) return;
      if (ativo) ativo.removeAttribute('aria-current');
      ativo = link;
      ativo.setAttribute('aria-current', 'location');
      var faixa = indice.getBoundingClientRect();
      var item = ativo.getBoundingClientRect();
      if (item.left < faixa.left || item.right > faixa.right) {
        indice.scrollLeft += item.left < faixa.left ? item.left - faixa.left : item.right - faixa.right;
      }
    }
    function sincroniza() {
      var atual = 0;
      secoes.forEach(function (secao, i) { if (secao.getBoundingClientRect().top <= linha) atual = i; });
      if (!destino) destaca(categorias[atual]);
    }
    function encerraNavegacao() {
      destino = null;
      sincroniza();
    }
    function observa() {
      if (observador) observador.disconnect();
      raiz.style.setProperty('--altura-navbar', topo.offsetHeight + 'px');
      raiz.style.setProperty('--altura-filtros', navigation.offsetHeight + 'px');
      linha = parseFloat(getComputedStyle(raiz).scrollPaddingTop) + 2;
      if ('IntersectionObserver' in window) {
        var fim = Math.max(0, document.documentElement.clientHeight - linha);
        observador = new IntersectionObserver(sincroniza, { rootMargin: '-' + (linha - 1) + 'px 0px -' + fim + 'px' });
        secoes.forEach(function (secao) { observador.observe(secao); });
      }
      sincroniza();
    }
    function select(key, focus, animar) {
      var mudou = keyAtual !== key;
      var fixo = mudou && keyAtual && navigation.getBoundingClientRect().top <= parseFloat(getComputedStyle(navigation).top) + 1;
      tabs.forEach(function (t) {
        var active = t.dataset.tab === key;
        t.setAttribute('aria-selected', String(active));
        t.tabIndex = active ? 0 : -1;
        var panel = document.getElementById(t.getAttribute('aria-controls'));
        if (panel.hidden === active) {
          panel.toggleAttribute('data-animando', active && animar && !focus);
          panel.hidden = !active;
        }
        if (active && focus) t.focus({ preventScroll: true });
      });
      if (!mudou) return;
      keyAtual = key;
      destino = null;
      indices.forEach(function (nav) { nav.hidden = nav.dataset.indice !== key; });
      indice = indices.find(function (nav) { return !nav.hidden; });
      categorias = $$('a', indice);
      secoes = categorias.map(function (link) { return document.getElementById(link.hash.slice(1)).closest('section'); });
      navigation.dataset.ativa = key;
      observa();
      if (fixo && animar) document.getElementById(key).scrollIntoView({ behavior: 'instant' });
      sincroniza();
    }
    indices.forEach(function (nav) {
      nav.addEventListener('click', function (e) {
        var link = e.target.closest('a');
        if (!link || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        controleTopo.iniciarAncora(encerraNavegacao);
        destino = link;
        destaca(link);

      });
    });
    document.addEventListener('scrollend', controleTopo.encerrarAncora);
    new MutationObserver(observa).observe(topo, { attributes: true, attributeFilter: ['data-topo'] });
    if ('ResizeObserver' in window) {
      var medidas = new ResizeObserver(observa);
      medidas.observe(topo);
      medidas.observe(navigation);
    }
    window.addEventListener('resize', observa);
    tabs.forEach(function (t, i) {
      function ativa(tab, focus) {
        select(tab.dataset.tab, focus, true);
        history.replaceState(null, '', '#' + tab.dataset.tab);
      }
      t.addEventListener('click', function () { ativa(t, false); });
      t.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          var n = (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
          ativa(tabs[n], true);
          e.preventDefault();
        }
      });
    });
    function selectFromHash() {
      var target = document.getElementById(location.hash.slice(1));
      var key = target && target.closest('[data-panel=bar]') ? 'bar' : 'cozinha';
      var mudou = keyAtual !== key;
      select(key);
      if (mudou && target && target.closest('[data-panel]')) target.scrollIntoView({ behavior: 'instant' });
    }
    list.hidden = false;
    selectFromHash();
    window.addEventListener('hashchange', selectFromHash);
  }

  function initAmigosNav(controleTopo) {
    var nav = document.querySelector('.amigos-nav');
    if (!nav || !controleTopo || !('IntersectionObserver' in window)) return;
    var cabecalho = document.querySelector('.topo');
    var raiz = document.documentElement;
    cabecalho.classList.add('topo--amigos');
    cabecalho.append(nav);
    nav.hidden = false;
    var acoes = document.querySelector('[data-amigos-acoes]');
    var marco = acoes.nextElementSibling;
    var faixa = nav.querySelector('.amigos-nav__links');
    var links = $$('a', faixa);
    var secoes = links.map(function (link) { return document.getElementById(link.hash.slice(1)); })
      .sort(function (a, b) { return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1; });
    var observador, observadorNav, linha, topo, ativo, destino;

    function destaca(id) {
      ativo = id;
      links.forEach(function (link) {
        if (link.hash === '#' + id) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      });
      var link = links.find(function (item) { return item.hash === '#' + id; });
      if (!link || !nav.hasAttribute('data-disponivel')) return;
      var faixaRect = faixa.getBoundingClientRect();
      var item = link.getBoundingClientRect();
      if (item.left < faixaRect.left || item.right > faixaRect.right) {
        faixa.scrollLeft += item.left < faixaRect.left ? item.left - faixaRect.left : item.right - faixaRect.right;
      }
    }

    function sincroniza() {
      if (destino) return;
      destaca(secoes.reduce(function (id, secao) {
        return secao.getBoundingClientRect().top <= linha ? secao.id : id;
      }, ''));
    }

    function atualizaBarra() {
      var disponivel = marco.getBoundingClientRect().top <= topo || nav.contains(document.activeElement);
      nav.toggleAttribute('data-disponivel', disponivel);
      if (disponivel) destaca(ativo);
    }

    function observa() {
      if (observador) observador.disconnect();
      if (observadorNav) observadorNav.disconnect();
      var altura = raiz.clientHeight;
      topo = cabecalho.offsetHeight;
      var alturaNav = nav.offsetHeight;
      cabecalho.style.setProperty('--amigos-nav-altura', alturaNav + 'px');
      raiz.style.setProperty('--amigos-recuo', topo + alturaNav + 8 + 'px');
      linha = topo + alturaNav + 10;

      function observarAte(callback, limite) {
        // A região inclui tudo acima da linha, inclusive saltos por âncora.
        return new IntersectionObserver(callback, {
          rootMargin: raiz.scrollHeight + 'px 0px -' + Math.max(0, altura - limite) + 'px',
        });
      }
      observador = observarAte(sincroniza, linha);
      secoes.forEach(function (secao) { observador.observe(secao); });
      observadorNav = observarAte(atualizaBarra, topo);
      observadorNav.observe(marco);
      sincroniza();
      atualizaBarra();
    }

    // As âncoras nativas mantêm o hash e o recuo, inclusive com movimento reduzido.
    document.getElementById('site-page').addEventListener('click', function (e) {
      var link = e.target.closest('a[href^="#"]');
      if (!link || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var alvo = document.getElementById(link.hash.slice(1));
      if (!alvo) return;
      controleTopo.iniciarAncora(function () {
        destino = null;
        sincroniza();
      });
      destino = alvo.id;
      if (secoes.includes(alvo)) destaca(destino);
    });
    document.addEventListener('scrollend', controleTopo.encerrarAncora);
    nav.addEventListener('focusout', function (e) {
      if (!nav.contains(e.relatedTarget) && marco.getBoundingClientRect().top > topo) {
        nav.removeAttribute('data-disponivel');
      }
    });
    window.addEventListener('resize', observa);
    if ('ResizeObserver' in window) {
      var medidas = new ResizeObserver(observa);
      medidas.observe(cabecalho);
      medidas.observe(nav);
    }
    observa();
  }

  /* 4. Formulários ------------------------------------------------------ */
  async function getTurnstileToken(form, sitekey, action) {
    var api = window.turnstile;
    if (!api) throw new Error();

    var container = document.createElement('div');
    container.style.position = 'absolute';
    form.appendChild(container);
    var widget;
    var timer;
    try {
      return await new Promise(function (resolve, reject) {
        var fail = function () { reject(new Error()); };
        timer = setTimeout(fail, 15000);
        widget = api.render(container, {
          sitekey: sitekey,
          action: action,
          retry: 'never',
          'response-field': false,
          callback: resolve,
          'error-callback': function () { fail(); return true; },
          'expired-callback': fail,
          'timeout-callback': fail
        });
      });
    } finally {
      clearTimeout(timer);
      try {
        if (widget != null) api.remove(widget);
      } finally {
        container.remove();
      }
    }
  }

  function initForms() {
    var turnstileScript = document.querySelector('script[data-turnstile-sitekey]');
    var sitekey = turnstileScript && turnstileScript.getAttribute('data-turnstile-sitekey');
    var forms = Array.prototype.slice.call(document.querySelectorAll('form[data-form]'));
    forms.forEach(function (form) {
      var status = form.querySelector('[data-form-status]') ||
        (form.nextElementSibling && form.nextElementSibling.hasAttribute('data-form-status') ? form.nextElementSibling : null);
      function say(msg, state) {
        if (!status) return;
        status.textContent = msg;
        status.setAttribute('data-state', state);
      }
      var sending = false;
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (sending) return;
        var email = form.querySelector('input[type="email"]');
        if (email && !email.checkValidity()) {
          say('Informe um e-mail válido.', 'erro');
          email.focus();
          return;
        }
        var data = { form: form.getAttribute('data-form'), page: location.pathname };
        Array.prototype.forEach.call(form.elements, function (el) {
          if (el.name) data[el.name] = el.value;
        });
        var btn = form.querySelector('[type="submit"]');
        sending = true;
        if (btn) btn.disabled = true;
        say('Enviando…', 'enviando');
        try {
          if (sitekey && !data.website) {
            try {
              data['cf-turnstile-response'] = await getTurnstileToken(form, sitekey, data.form);
            } catch {
              say('Não foi possível verificar o envio. Tente novamente.', 'erro');
              return;
            }
          }
          var res = await fetch('/api/forms', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
          });
          if (res.ok) {
            say('Recebemos sua mensagem. Obrigado!', 'ok');
            form.reset();
            if (!data.website && window.clubeAnalytics) {
              var outcome = await res.json().catch(function () { return null; });
              if (outcome && outcome.ok === true) window.clubeAnalytics.recordForm(data.form);
            }
          } else if (res.status === 503 || res.status === 404 || res.status === 405) {
            say('O envio pelo site ainda não está ativo. Escreva para contato@clubedejazzdocafe.com.', 'erro');
          } else {
            var body = await res.json().catch(function () { return {}; });
            say((body && body.message) || 'Não foi possível enviar agora. Tente novamente.', 'erro');
          }
        } catch {
          say('Sem conexão com o servidor. Tente novamente.', 'erro');
        } finally {
          sending = false;
          if (btn) btn.disabled = false;
        }
      });
    });
  }

  /* 5. Compartilhar ----------------------------------------------------- */
  function initShare() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-share]'), function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var url = a.href;
        var title = document.title;
        if (navigator.share) {
          navigator.share({ title: title, url: url }).catch(function () {});
        } else if (navigator.clipboard) {
          navigator.clipboard.writeText(url).then(function () {
            var old = a.textContent;
            a.textContent = 'Link copiado';
            setTimeout(function () { a.textContent = old; }, 2000);
          });
        }
      });
    });
  }

  /* Links ainda sem destino definido: não fazem nada e avisam no console */
  function initPending() {
    Array.prototype.forEach.call(document.querySelectorAll('a[data-pendente]'), function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        if (window.console) console.info('Link pendente:', a.getAttribute('data-pendente'), '(ver PENDENCIAS.md)');
      });
    });
  }

  async function initArchiveVideos() {
    var list = document.querySelector('[data-youtube-archive]');
    if (!list) return;
    var cards = list.querySelectorAll('.videos__card');
    try {
      var response = await fetch('/api/youtube?feed=archive');
      if (!response.ok) return;
      var data = await response.json();
      var videos = list.dataset.youtubeArchive === 'live' ? data.liveVideos : data.videos;
      if (!Array.isArray(videos) || videos.length !== cards.length) return;
      var dateFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' });
      var numberFormat = new Intl.NumberFormat('pt-BR');
      cards.forEach(function (card, index) {
        var video = videos[index];
        card.href = video.url;
        card.querySelector('img').src = video.thumbnail;
        card.querySelector('.videos__titulo').textContent = video.title;
        var metadata = card.querySelector('.meta');
        if (metadata) {
          var date = new Date(video.date);
          var views = Number(video.views);
          metadata.textContent = [
            Number.isFinite(date.getTime()) ? dateFormat.format(date) : '',
            Number.isSafeInteger(views) ? numberFormat.format(views) + (views === 1 ? ' visualização' : ' visualizações') : '',
          ].filter(Boolean).join(' · ');
          metadata.hidden = !metadata.textContent;
        }
      });
    } catch {
      // Mantém os cards editoriais já renderizados.
    }
  }

  function initArchiveShows() {
    var archive = document.querySelector('[data-arquivo-shows]');
    if (!archive) return;
    var rows = $$('.gig', archive.querySelector('[data-arquivo-lista]'));
    var more = archive.querySelector('[data-arquivo-mais]');
    var visible = 6;
    rows.forEach(function (row, i) { row.hidden = i >= visible; });
    more.hidden = visible >= rows.length;
    more.addEventListener('click', function (event) {
      var first = rows[visible];
      visible += 6;
      rows.forEach(function (row, i) {
        row.toggleAttribute('data-entrada', event.detail > 0 && row.hidden && i < visible);
        row.hidden = i >= visible;
      });
      more.hidden = visible >= rows.length;
      if (first) first.querySelector('.gig__nome a')?.focus();
    });
  }

  function initSectionMotion() {
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        entry.target.setAttribute('data-secao-entrada', '');
      });
    });
    $$('main > .secao:not(.secao--intro, .cardapio) > .wrap > :is(.cabeca, h2)').forEach(function (heading) {
      if (heading.getBoundingClientRect().top >= window.innerHeight) observer.observe(heading);
    });
  }

  function init() {
    menu();
    var controleTopo = topoInteligente();
    abertura();
    filtro();
    initTabs(controleTopo);
    initAmigosNav(controleTopo);
    initForms();
    initShare();
    initPending();
    initArchiveVideos();
    initArchiveShows();
    initSectionMotion();
  }
  function redirectLegacySupport() {
    var hash = location.hash;
    if (location.pathname !== '/o-clube/' || !/^#(?:amigos|cota-(?:groove|swing|jam-session)|festival-(?:so-bigs|piano-duo|savassi-festival))$/.test(hash)) return;
    location.replace('/amigos-do-clube/' + location.search + (hash === '#amigos' ? '' : hash));
  }
  redirectLegacySupport();
  window.addEventListener('hashchange', redirectLegacySupport);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

(function () {
  var aviso = document.querySelector('.abertura__pausa');
  if (!aviso) return;

  // Meia-noite em America/Sao_Paulo.
  var retorno = Date.parse('2027-01-11T00:00:00-03:00');
  var timer;
  function atualizarAviso() {
    clearTimeout(timer);
    var restante = retorno - Date.now();
    aviso.hidden = restante <= 0;
    if (restante > 0) timer = setTimeout(atualizarAviso, Math.min(restante, 86400000));
  }
  atualizarAviso();
  window.addEventListener('pageshow', atualizarAviso);
  document.addEventListener('visibilitychange', atualizarAviso);
})();
