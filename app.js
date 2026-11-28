(() => {
  const $ = id => document.getElementById(id);
  const screens = document.querySelectorAll('.screen');
  const show = id => screens.forEach(s => s.classList.toggle('active', s.id === id));
  const ROLE = { master: 'マスター', insider: 'インサイダー', common: '庶民' };
  const DESC = {
    master: 'お題を知っています。「はい/いいえ」で質問に答えましょう。',
    insider: 'お題を知っています。庶民のフリをして、バレないように正解へ導こう。',
    common: 'お題を知りません。質問してお題を当てましょう。'
  };

  let names = JSON.parse(localStorage.getItem('insider-names') || 'null') || ['プレイヤー1', 'プレイヤー2', 'プレイヤー3', 'プレイヤー4'];
  let g = null; // game state
  let timerId = null;

  /* ---------- Setup ---------- */
  const masterPlayer = $('master-player');

  function playerNames() {
    const used = new Set();
    return names.map((name, i) => {
      const base = name.trim() || `プレイヤー${i + 1}`;
      let label = base;
      for (let suffix = 2; used.has(label); suffix++) label = base + suffix;
      used.add(label);
      return label;
    });
  }

  function renderMasterOptions(selected = masterPlayer.selectedIndex) {
    const options = playerNames().map(name => new Option(name));
    masterPlayer.replaceChildren(new Option('ランダムに決める'), ...options);
    masterPlayer.selectedIndex = selected;
  }

  function renderPlayers(selectedMaster = masterPlayer.selectedIndex) {
    const ul = $('player-list'); ul.innerHTML = '';
    names.forEach((n, i) => {
      const li = document.createElement('li');
      const inp = document.createElement('input');
      inp.type = 'text'; inp.value = n; inp.maxLength = 10;
      inp.addEventListener('input', () => {
        names[i] = inp.value;
        renderMasterOptions();
      });
      li.appendChild(inp);
      const rm = document.createElement('button');
      rm.className = 'btn rm'; rm.textContent = '✕'; rm.setAttribute('aria-label', '削除');
      rm.onclick = () => {
        if (names.length <= 3) return;
        let selected = masterPlayer.selectedIndex;
        const removed = i + 1;
        if (selected === removed) selected = 0;
        else if (selected > removed) selected--;
        names.splice(i, 1);
        renderPlayers(selected);
      };
      li.appendChild(rm);
      ul.appendChild(li);
    });
    $('btn-add-player').hidden = names.length >= 10;
    renderMasterOptions(selectedMaster);
  }
  $('btn-add-player').onclick = () => { names.push('プレイヤー' + (names.length + 1)); renderPlayers(); };

  const categories = Object.keys(TOPICS);
  const cat = $('category');
  cat.innerHTML = '<option value="all">全カテゴリ</option>' +
    categories.map(k => `<option>${k}</option>`).join('');
  document.querySelectorAll('input[name=topic-mode]').forEach(r => r.onchange = () => {
    $('category-wrap').hidden = document.querySelector('input[name=topic-mode]:checked').value === 'custom';
  });

  const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fmt = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  /* ---------- Topics ---------- */
  let categoryDeck = [];
  let lastRandomCategory;
  const topicDecks = new Map();
  let lastTopic;

  function shuffledDeck(items, previous) {
    const deck = shuffle(items);
    if (deck.length > 1 && deck[0] === previous) [deck[0], deck[1]] = [deck[1], deck[0]];
    return deck;
  }

  function drawTopic(category) {
    if (category === 'all') {
      if (!categoryDeck.length) categoryDeck = shuffledDeck(categories, lastRandomCategory);
      category = categoryDeck.shift();
      lastRandomCategory = category;
    }

    let deck = topicDecks.get(category);
    if (!deck?.length) {
      deck = shuffledDeck(TOPICS[category], lastTopic);
      topicDecks.set(category, deck);
    }
    lastTopic = deck.shift();
    return lastTopic;
  }

  /* ---------- Game flow ---------- */
  function newGame() {
    names = playerNames();
    localStorage.setItem('insider-names', JSON.stringify(names));
    const mode = document.querySelector('input[name=topic-mode]:checked').value;
    const idx = shuffle(names.map((_, i) => i));
    const selected = masterPlayer.selectedIndex - 1;
    const master = selected < 0 ? idx[0] : selected;
    const roles = names.map(() => 'common');
    roles[master] = 'master';
    roles[idx.find(i => i !== master)] = 'insider';
    const topic = mode === 'random' ? drawTopic(cat.value) : null;
    g = { mode, topic, roles, order: shuffle(names.map((_, i) => i)), step: 0, limit: +$('time-limit').value, votes: [], voteStep: 0 };
    nextReveal();
  }

  function nextReveal() {
    // The master must pick custom topic first, so master goes first in custom mode
    if (g.step === 0 && g.mode === 'custom') g.order.sort((a, b) => (g.roles[b] === 'master') - (g.roles[a] === 'master'));
    if (g.step >= g.order.length) return startQuiz();
    const p = g.order[g.step];
    $('pass-label').textContent = `役職確認 (${g.step + 1}/${g.order.length})`;
    $('pass-name').textContent = names[p];
    $('pass-hint').textContent = '端末を渡して、他の人は目を閉じてください';
    $('btn-pass-ok').textContent = '自分の番です';
    $('btn-pass-ok').onclick = () => showRole(p);
    show('screen-pass');
  }

  function showRole(p) {
    const r = g.roles[p];
    const card = $('role-card'); card.className = 'card center role-card ' + r;
    $('role-name').textContent = ROLE[r];
    $('role-desc').textContent = DESC[r];
    const custom = $('custom-topic');
    const needInput = r === 'master' && g.mode === 'custom';
    custom.hidden = !needInput; custom.value = '';
    $('role-topic-wrap').hidden = !(r !== 'common' && !needInput);
    $('role-topic').textContent = g.topic || '';
    $('role-topic-wrap').querySelector('.small').textContent = 'お題';
    $('btn-role-ok').onclick = () => {
      if (needInput) {
        const v = custom.value.trim();
        if (!v) { custom.focus(); return; }
        g.topic = v;
      }
      g.step++; nextReveal();
    };
    show('screen-role');
  }

  function startQuiz() {
    const m = g.roles.indexOf('master');
    $('quiz-master').textContent = names[m];
    g.left = g.limit; g.paused = false;
    $('btn-pause').textContent = '一時停止';
    updateQuiz(); show('screen-quiz');
    clearInterval(timerId);
    timerId = setInterval(() => {
      if (g.paused) return;
      g.left--; updateQuiz();
      if (g.left <= 0) { clearInterval(timerId); timeout(); }
    }, 1000);
  }
  function updateQuiz() {
    $('timer').textContent = fmt(g.left);
    $('timer').classList.toggle('low', g.left <= 30);
    $('bar-fill').style.width = (g.left / g.limit * 100) + '%';
  }
  $('btn-pause').onclick = () => {
    g.paused = !g.paused; $('btn-pause').textContent = g.paused ? '再開' : '一時停止';
  };
  $('btn-correct').onclick = () => { clearInterval(timerId); startDiscuss(); };
  $('btn-timeout').onclick = () => { clearInterval(timerId); timeout(); };

  function timeout() {
    finish({ timeout: true });
  }

  function startDiscuss() {
    $('answer-reveal').textContent = g.topic;
    g.dleft = 180; $('dtimer').textContent = fmt(g.dleft);
    $('dtimer').classList.remove('low');
    show('screen-discuss');
    clearInterval(timerId);
    timerId = setInterval(() => {
      g.dleft--; $('dtimer').textContent = fmt(Math.max(g.dleft, 0));
      $('dtimer').classList.toggle('low', g.dleft <= 20);
      if (g.dleft <= 0) { clearInterval(timerId); startVote(); }
    }, 1000);
  }
  $('btn-to-vote').onclick = () => { clearInterval(timerId); startVote(); };

  function startVote() {
    g.votes = []; g.voteStep = 0; nextVoter();
  }
  function nextVoter() {
    if (g.voteStep >= names.length) return finish({ timeout: false });
    const v = g.voteStep;
    $('pass-label').textContent = `投票 (${v + 1}/${names.length})`;
    $('pass-name').textContent = names[v];
    $('pass-hint').textContent = '端末を渡してください。他の人は見ないで';
    $('btn-pass-ok').textContent = '投票する';
    $('btn-pass-ok').onclick = () => showVoteOptions(v);
    show('screen-pass');
  }
  function showVoteOptions(v) {
    $('vote-voter').textContent = names[v] + ' の投票';
    const box = $('vote-options'); box.innerHTML = '';
    names.forEach((n, i) => {
      if (i === v) return;
      const b = document.createElement('button'); b.className = 'btn'; b.textContent = n;
      b.onclick = () => { g.votes[v] = i; g.voteStep++; nextVoter(); };
      box.appendChild(b);
    });
    show('screen-vote');
  }

  function finish({ timeout }) {
    const ins = g.roles.indexOf('insider');
    const title = $('result-title'), sub = $('result-sub'), votesBox = $('result-votes');
    votesBox.innerHTML = '';
    if (timeout) {
      title.textContent = '全員の敗北…'; title.className = 'result-title lose';
      sub.textContent = '時間内にお題を当てられませんでした。(お題: ' + g.topic + ')';
    } else {
      const tally = names.map(() => 0);
      g.votes.forEach(t => tally[t]++);
      const max = Math.max(...tally);
      const top = tally.map((c, i) => c === max ? i : -1).filter(i => i >= 0);
      const caught = top.length === 1 && top[0] === ins;
      title.textContent = caught ? '庶民の勝利!' : 'インサイダーの勝利!';
      title.className = 'result-title ' + (caught ? 'win' : 'lose');
      sub.textContent = caught ? '見事インサイダーを見破りました。' :
        (top.length > 1 ? '同数票のため、インサイダーが逃げ切りました。' : '誤った人を指名してしまいました…');
      votesBox.innerHTML = '<h2>投票結果</h2>' + names.map((n, i) =>
        `<div class="line">${esc(n)}: ${tally[i]}票</div>`).join('');
    }
    $('result-roles').innerHTML = '<h2>役職</h2>' + names.map((n, i) =>
      `<div class="line"><span class="tag ${g.roles[i]}">${ROLE[g.roles[i]]}</span>${esc(n)}</div>`).join('');
    show('screen-result');
  }
  const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  $('btn-start').onclick = newGame;
  $('btn-again').onclick = newGame;
  $('btn-home').onclick = () => { clearInterval(timerId); renderPlayers(); show('screen-setup'); };

  renderPlayers();
})();
