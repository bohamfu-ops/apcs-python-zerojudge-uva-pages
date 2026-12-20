function traceElement(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function traceLabel(value) {
  if (typeof value === 'string') return value;
  const delimiters = { tuple: ['(', ')'], set: ['{', '}'], dict: ['{', '}'] };
  const [open, close] = delimiters[value.kind] ?? ['[', ']'];
  const items = value.items.map(traceLabel);
  if (value.size > value.items.length) items.push('…');
  return `${open}${items.join(', ')}${close}`;
}

function traceCells(items, previous, pointer) {
  const cells = traceElement('div', 'trace-cells');
  for (const [index, value] of items.entries()) {
    const cell = traceElement('span', 'trace-cell', traceLabel(value));
    cell.title = `索引 ${index}：${traceLabel(value)}`;
    if (previous && traceLabel(value) !== (previous[index] === undefined ? '' : traceLabel(previous[index]))) {
      cell.classList.add('trace-changed');
    }
    if (index === pointer) cell.classList.add('trace-pointer');
    cells.append(cell);
  }
  return cells;
}

function traceBoardValue(name, value, before, context) {
  if (typeof value === 'string') return traceElement('code', 'trace-scalar', value);
  const { problem, source, state } = context;
  const selector = problem === 'c124' && name === 'maze' && state.cur?.items;
  const floor = selector ? Number(selector[0]) : 0;
  const shown = problem === 'c124' && name === 'maze' ? value.items[floor] : value;
  const previous = problem === 'c124' && name === 'maze' ? before?.items[floor] : before;
  const board = traceElement('div', 'trace-collection');
  if (!shown?.items.length) {
    board.textContent = traceLabel(value);
    return board;
  }

  if (shown.kind === 'dict') {
    for (const pair of shown.items) {
      const [key, entry] = pair.items;
      board.append(traceElement('div', 'trace-pair', `${traceLabel(key)} → ${traceLabel(entry)}`));
    }
  } else {
    const isTextGrid = name === 'grid' || name === 'maze';
    const useMatrix = (isTextGrid || name === 'matrix' || name === 'piles') && shown.items.every(
      row => row?.items || (typeof row === 'string' && /^['"][.*#SE]+['"]$/.test(row))
    );
    const indices = source.match(new RegExp(`\\b${name}\\[([a-zA-Z_]+)\\](?:\\[([a-zA-Z_]+)\\])?`));
    const pointer = indices ? Number(state[indices[1]]) : -1;
    const second = indices?.[2] ? Number(state[indices[2]]) : -1;
    if (useMatrix) {
      if (name === 'maze') board.append(traceElement('div', 'trace-kind', `樓層 ${floor}`));
      for (const [rowIndex, row] of shown.items.entries()) {
        const oldRow = previous?.items[rowIndex];
        const items = row.items ?? Array.from(row.slice(1, -1));
        const oldItems = oldRow?.items ?? (oldRow ? Array.from(oldRow.slice(1, -1)) : null);
        const activeColumn = name === 'maze' && selector && Number(selector[1]) === rowIndex
          ? Number(selector[2]) : rowIndex === pointer ? second : -1;
        const rowView = traceElement('div', 'trace-matrix-row');
        rowView.append(traceElement('span', 'trace-coordinate', rowIndex),
          traceCells(items, oldItems, activeColumn));
        board.append(rowView);
      }
    } else {
      if (shown.kind === 'deque' || name === 'stack') {
        const label = shown.kind === 'deque' ? '佇列 · 左端先取' : '堆疊 · 右端為頂';
        board.append(traceElement('div', 'trace-kind', label));
      }
      board.append(traceCells(shown.items, previous?.items, pointer));
    }
  }
  if (shown.size > shown.items.length) {
    board.append(traceElement('div', 'trace-kind', `顯示前 ${shown.items.length} 項，共 ${shown.size} 項`));
  }
  return board;
}

function traceStream(node, glyphs, before, after, showRest) {
  node.replaceChildren();
  if (before) node.append(traceElement('span', 'trace-past', glyphs.slice(0, before).join('')));
  if (after > before) node.append(traceElement('span', 'trace-fresh', glyphs.slice(before, after).join('')));
  if (showRest && after < glyphs.length) node.append(glyphs.slice(after).join(''));
  if (!node.hasChildNodes()) node.textContent = showRest ? '無輸入' : '尚無輸出';
  if (!showRest) node.scrollTop = node.scrollHeight;
}

function initializeTrace(player) {
  const field = name => player.querySelector(`[data-trace="${name}"]`);
  const data = JSON.parse(field('data').textContent);
  const select = field('case');
  const speed = field('speed');
  const progress = field('progress');
  const code = field('code');
  const play = field('play');
  const explanation = field('explanation');
  const output = field('output');
  const values = field('values');
  let current;
  let inputGlyphs;
  let outputGlyphs;
  let snapshots;
  let step = 0;
  let timer;
  let activeRow;

  const rows = code.querySelectorAll('.trace-line');
  for (const [index, entry] of data.cases.entries()) {
    const option = traceElement('option', '', entry.name);
    option.value = index;
    select.append(option);
  }

  function render() {
    const frame = current.frames[step - 1];
    const before = current.frames[step - 2];
    const state = snapshots[step];
    const previous = snapshots[step - 1] ?? {};
    const last = step === current.frames.length;
    progress.value = step;
    progress.setAttribute('aria-valuetext', `第 ${step} 步，共 ${current.frames.length} 步`);
    field('count').textContent = `${step} / ${current.frames.length} 步`;
    field('reset').disabled = step === 0;
    field('prev').disabled = step === 0;
    field('next').disabled = last;

    if (activeRow) activeRow.removeAttribute('aria-current');
    activeRow = frame ? rows[frame.line - 1] : null;
    if (activeRow) {
      activeRow.setAttribute('aria-current', 'step');
      const offset = activeRow.offsetTop;
      if (offset < code.scrollTop || offset + activeRow.offsetHeight > code.scrollTop + code.clientHeight) {
        code.scrollTop = Math.max(0, offset - code.clientHeight / 3);
      }
    } else {
      code.scrollTop = 0;
    }

    explanation.replaceChildren();
    explanation.append(traceElement('strong', 'trace-step', frame ? `第 ${frame.line} 行` : '準備開始'));
    explanation.append(traceElement('div', 'trace-note', frame
      ? data.explanations[frame.line] : '按播放或下一步，觀察程式執行後的變化。'));
    if (frame?.branch) {
      const [kind, entered] = frame.branch;
      const condition = kind === 'for' ? (entered ? '取得下一項' : '迭代結束')
        : (entered ? 'True · 進入區塊' : 'False · 跳過區塊');
      explanation.append(traceElement('div', `trace-branch ${entered ? 'entered' : ''}`, condition));
    }
    if (frame && frame.written > (before?.written ?? 0)) {
      explanation.append(traceElement('div', 'trace-result', '本步寫入標準輸出'));
    }
    if (last) explanation.append(traceElement('div', 'trace-result', '執行完畢 · 輸出與測資相符'));

    traceStream(field('input'), inputGlyphs, before?.read ?? 0, frame?.read ?? 0, true);
    traceStream(output, outputGlyphs, before?.written ?? 0, frame?.written ?? 0, false);
    output.classList.toggle('trace-result', last);

    const scroll = values.scrollTop;
    values.replaceChildren();
    const source = frame ? data.lines[frame.line - 1] : '';
    for (const name of data.watch ?? Object.keys(state)) {
      if (!Object.hasOwn(state, name)) continue;
      const changed = Object.hasOwn(frame.changes, name);
      const card = traceElement('div', `trace-value${changed ? ' trace-changed' : ''}`);
      const heading = traceElement('div', 'trace-var-name', name);
      if (changed) heading.append(traceElement('span', '', Object.hasOwn(previous, name) ? '更新' : '設定'));
      card.append(heading, traceBoardValue(name, state[name], previous[name], { problem: data.problem, source, state }));
      values.append(card);
    }
    if (!values.hasChildNodes()) values.append(traceElement('div', 'trace-kind', '尚未設定追蹤變數'));
    values.scrollTop = scroll;
  }

  function pause() {
    window.clearTimeout(timer);
    timer = undefined;
    play.textContent = '播放';
  }

  function seek(target) {
    pause();
    step = Math.min(Math.max(target, 0), current.frames.length);
    render();
  }

  function loadCase() {
    current = data.cases[Number(select.value)];
    inputGlyphs = Array.from(current.input);
    outputGlyphs = Array.from(current.output);
    progress.max = current.frames.length;
    snapshots = [{}];
    for (const frame of current.frames) {
      const state = { ...snapshots[snapshots.length - 1] };
      for (const [name, value] of Object.entries(frame.changes)) {
        if (value === null) delete state[name];
        else state[name] = value;
      }
      snapshots.push(state);
    }
    values.scrollTop = 0;
    seek(0);
  }

  function tick() {
    step++;
    render();
    if (step === current.frames.length) pause();
    else timer = window.setTimeout(tick, 700 / Number(speed.value));
  }

  play.addEventListener('click', () => {
    if (timer !== undefined) {
      pause();
      return;
    }
    if (step === current.frames.length) seek(0);
    play.textContent = '暫停';
    tick();
  });
  field('reset').addEventListener('click', () => seek(0));
  field('prev').addEventListener('click', () => seek(step - 1));
  field('next').addEventListener('click', () => seek(step + 1));
  progress.addEventListener('input', () => seek(Number(progress.value)));
  select.addEventListener('change', loadCase);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  loadCase();
}

document.querySelectorAll('.trace-player').forEach(initializeTrace);
