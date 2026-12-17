(function () {
  const TODAY = startOfDay(new Date());
  const YESTERDAY = addDays(TODAY, -1);
  const MAX_VISIBLE = 10;
  const MAX_HIDDEN = 20;
  const MAX_TAGS = 5;

  const state = {
    view: 'dashboard',
    activeTag: 'all',
    filter: 'pending',
    tagsCollapsed: false,
    tags: [
      { id: 't1', name: '健康' },
      { id: 't2', name: '成长' }
    ],
    habits: [],
    hidden: [],
    editingHabitId: null,
    editingTagId: null,
    assignHabitId: null,
    makeupHabitId: null,
    deletingTagId: null,
    confirm: null,
    openMenuId: null
  };

  const $ = function (id) { return document.getElementById(id); };

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }
  function addDays(date, offset) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);
  }
  function pad(value) { return String(value).padStart(2, '0'); }
  function dateKey(date) { return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()); }
  function sameDay(a, b) { return dateKey(a) === dateKey(b); }
  function formatDay(date) {
    const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    return (date.getMonth() + 1) + '月' + date.getDate() + '日 · ' + weekdays[date.getDay()];
  }
  function icon(name, extra) {
    return '<svg class="icon' + (extra ? ' ' + extra : '') + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }
  function escapeHTML(value) {
    return String(value).replace(/[&<>'"]/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char];
    });
  }
  function normalizeName(value) { return String(value || '').trim().toLowerCase(); }

  /* ---------- 数据初始化 ---------- */
  function seedHabit(config) {
    const days = {};
    for (let i = 1; i <= 40; i++) {
      const date = addDays(TODAY, -i);
      const rest = (config.id * 13 + i * 7) % 10;
      let count = 0;
      if (rest < 6) count = config.target;
      else if (rest < 8) count = Math.max(0, config.target - 1);
      days[dateKey(date)] = { count: count, makeup: 0 };
    }
    return Object.assign({ days: days, tagId: null }, config);
  }

  function initData() {
    state.habits = [
      seedHabit({ id: 1, name: '喝水', target: 3, tagId: 't1', icon: 'water' }),
      seedHabit({ id: 2, name: '阅读 30 分钟', target: 1, tagId: 't2', icon: 'book' }),
      seedHabit({ id: 3, name: '运动', target: 1, tagId: 't1', icon: 'run' }),
      seedHabit({ id: 4, name: '冥想', target: 2, tagId: null, icon: 'moon' })
    ];
    state.hidden = [
      seedHabit({ id: 101, name: '早起', target: 1, tagId: 't2', icon: 'sun' }),
      seedHabit({ id: 102, name: '练字', target: 1, tagId: null, icon: 'pen' })
    ];
    const todaySeed = { 1: 1, 2: 1, 3: 0, 4: 2 };
    const yesterdaySeed = { 1: 1, 2: 1, 3: 1, 4: 2 };
    state.habits.concat(state.hidden).forEach(function (habit) {
      habit.days[dateKey(TODAY)] = { count: todaySeed[habit.id] || 0, makeup: 0 };
      if (yesterdaySeed[habit.id] !== undefined) {
        habit.days[dateKey(YESTERDAY)] = { count: yesterdaySeed[habit.id], makeup: 0 };
      }
    });
  }

  /* ---------- 统计 ---------- */
  function recordOf(habit, date) {
    return habit.days[dateKey(date)] || { count: 0, makeup: 0 };
  }
  function isComplete(habit, date) {
    return recordOf(habit, date).count >= habit.target;
  }
  function totalOf(habit) {
    return Object.keys(habit.days).reduce(function (sum, key) { return sum + habit.days[key].count; }, 0);
  }
  function streakOf(habit) {
    let cursor = isComplete(habit, TODAY) ? TODAY : addDays(TODAY, -1);
    let streak = 0;
    while (isComplete(habit, cursor) && streak < 400) {
      streak += 1;
      cursor = addDays(cursor, -1);
    }
    return streak;
  }
  function tagOf(habit) {
    return state.tags.find(function (tag) { return tag.id === habit.tagId; }) || null;
  }
  function habitsOfTag(tagId) {
    return state.habits.filter(function (habit) { return (habit.tagId || null) === tagId; });
  }

  /* ---------- 渲染 ---------- */
  function navTagRow(id, name, count, editable, waiting) {
    const active = state.view === 'dashboard' && state.activeTag === id;
    return '<div class="nav-tag' + (active ? ' active' : '') + '">' +
      '<button class="nav-tag-label" data-select-tag="' + id + '">' +
        '<span class="nav-tag-name">' + escapeHTML(name) + '</span>' +
        (waiting ? '<span class="dot" aria-label="有未完成习惯"></span>' : '') +
        '<span class="nav-tag-count">' + count + '</span>' +
      '</button>' +
      (editable
        ? '<span class="nav-tag-actions">' +
            '<button class="nav-tag-icon" data-edit-tag="' + id + '" aria-label="编辑标签 ' + escapeHTML(name) + '">' + icon('pen', 'icon-sm') + '</button>' +
            '<button class="nav-tag-icon danger" data-delete-tag="' + id + '" aria-label="删除标签 ' + escapeHTML(name) + '">' + icon('trash', 'icon-sm') + '</button>' +
          '</span>'
        : '') +
      '</div>';
  }

  function hasWaiting(list) {
    return list.some(function (habit) { return !isComplete(habit, TODAY); });
  }

  function renderNavTags() {
    const parts = [
      navTagRow('all', '全部标签', state.habits.length, false, hasWaiting(state.habits)),
      navTagRow('none', '未分类', habitsOfTag(null).length, false, hasWaiting(habitsOfTag(null)))
    ];
    state.tags.forEach(function (tag) {
      const list = habitsOfTag(tag.id);
      parts.push(navTagRow(tag.id, tag.name, list.length, true, hasWaiting(list)));
    });
    const full = state.tags.length >= MAX_TAGS;
    parts.push('<button class="nav-tag-add" id="add-tag-btn"' + (full ? ' disabled title="最多 5 个标签"' : '') + '>' +
      icon('plus', 'icon-sm') + '新增标签</button>');

    $('nav-tags').innerHTML = parts.join('');
    $('tag-group').classList.toggle('collapsed', state.tagsCollapsed);
    $('tag-group-toggle').setAttribute('aria-expanded', String(!state.tagsCollapsed));
  }

  function cardMenu(habit) {
    return '<div class="menu-wrap' + (state.openMenuId === habit.id ? ' open' : '') + '">' +
      '<button class="icon-btn" data-menu="' + habit.id + '" aria-label="更多操作" aria-expanded="' + (state.openMenuId === habit.id) + '">' + icon('more') + '</button>' +
      '<div class="card-menu">' +
        '<button data-act="makeup" data-id="' + habit.id + '">' + icon('calendar', 'icon-sm') + '补打卡</button>' +
        '<button data-act="edit" data-id="' + habit.id + '">' + icon('pen', 'icon-sm') + '编辑习惯</button>' +
        '<button data-act="hide" data-id="' + habit.id + '">' + icon('hide', 'icon-sm') + '隐藏习惯</button>' +
        '<button class="danger" data-act="delete" data-id="' + habit.id + '">' + icon('trash', 'icon-sm') + '删除习惯</button>' +
        '<div class="menu-divider"></div>' +
        '<button data-act="tag" data-id="' + habit.id + '">' + icon('tag', 'icon-sm') + '新增/修改标签</button>' +
      '</div></div>';
  }

  function habitCard(habit) {
    const today = recordOf(habit, TODAY).count;
    const complete = today >= habit.target;
    const percent = Math.min(100, Math.round(today / habit.target * 100));
    const tag = tagOf(habit);
    return '<article class="habit-card">' +
      '<div class="habit-top">' +
        '<div class="habit-heading">' +
          '<span class="habit-icon">' + icon(habit.icon) + '</span>' +
          '<div><h2 class="habit-name">' + escapeHTML(habit.name) + (complete ? '' : '<span class="dot" aria-label="今日待完成"></span>') + '</h2>' +
          '<p class="habit-meta"><span>每日 ' + habit.target + ' 次</span>' + (tag ? '<span class="tag-chip">' + escapeHTML(tag.name) + '</span>' : '') + '</p></div>' +
        '</div>' +
        cardMenu(habit) +
      '</div>' +
      '<div class="habit-stats">' +
        '<div><span class="stat-value">' + streakOf(habit) + ' 天</span><span class="stat-label">当前连续</span></div>' +
        '<div><span class="stat-value">' + totalOf(habit) + ' 次</span><span class="stat-label">累计打卡</span></div>' +
      '</div>' +
      '<div class="habit-bottom">' +
        '<div><span class="progress-label">今日 ' + today + '/' + habit.target + '</span>' +
          '<div class="progress-track" aria-label="今日完成 ' + percent + '%"><div class="progress-fill" style="width:' + percent + '%"></div></div></div>' +
        '<div class="habit-actions">' +
          (today > 0 ? '<button class="text-btn" data-cancel="' + habit.id + '">撤销</button>' : '') +
          '<button class="btn ' + (complete ? 'btn-primary' : 'btn-secondary') + '" data-checkin="' + habit.id + '"' + (complete ? ' disabled' : '') + '>' +
            (complete ? icon('check', 'icon-sm') + '已完成' : icon('plus', 'icon-sm') + '打卡') + '</button>' +
        '</div>' +
      '</div></article>';
  }

  function hiddenCard(habit) {
    const tag = tagOf(habit);
    return '<article class="hidden-card">' +
      '<span class="habit-icon">' + icon(habit.icon) + '</span>' +
      '<div class="hidden-info"><h2 class="habit-name">' + escapeHTML(habit.name) + '</h2>' +
      '<p class="hidden-meta">每日 ' + habit.target + ' 次 · 累计 ' + totalOf(habit) + ' 次' + (tag ? ' · ' + escapeHTML(tag.name) : '') + '</p></div>' +
      '<button class="btn btn-secondary" data-restore="' + habit.id + '">' + icon('restore', 'icon-sm') + '恢复</button>' +
      '<button class="icon-btn" data-act="delete" data-id="' + habit.id + '" aria-label="删除 ' + escapeHTML(habit.name) + '">' + icon('trash') + '</button>' +
      '</article>';
  }

  function emptyState() {
    if (state.filter === 'done') {
      return '<div class="empty"><strong>还没有已完成的习惯</strong>完成任意一个习惯后会出现在这里。</div>';
    }
    if (!visibleHabits().length) {
      return '<div class="empty"><strong>这里还没有习惯</strong>点击右上角「新增习惯」开始记录。</div>';
    }
    return '<div class="empty"><strong>今天已全部完成</strong>当前条件下没有待完成的习惯，可切换到「已完成」查看。</div>';
  }

  function visibleHabits() {
    return state.habits.filter(function (habit) {
      if (state.activeTag === 'none') return !habit.tagId;
      if (state.activeTag !== 'all') return habit.tagId === state.activeTag;
      return true;
    });
  }

  function render() {
    $('page-date').textContent = formatDay(TODAY);
    if (state.activeTag === 'all') $('page-title').textContent = '今天';
    else if (state.activeTag === 'none') $('page-title').textContent = '未分类';
    else {
      const tag = state.tags.find(function (item) { return item.id === state.activeTag; });
      $('page-title').textContent = tag ? tag.name : '今天';
    }

    renderNavTags();

    const scope = visibleHabits();
    const scopedComplete = scope.filter(function (habit) { return isComplete(habit, TODAY); }).length;
    const waitingCount = scope.length - scopedComplete;
    $('done-count').textContent = scopedComplete;
    $('total-count').textContent = scope.length;
    $('summary-title').textContent = scope.length === 0
      ? (state.activeTag === 'all' ? '今天，从第一个习惯开始' : '这个标签下还没有习惯')
      : waitingCount === 0 ? '已全部完成' : '还有 ' + waitingCount + ' 项待完成';
    $('summary-dot').hidden = waitingCount === 0;
    const globalWaiting = state.habits.filter(function (habit) { return !isComplete(habit, TODAY); }).length;
    $('nav-dot').hidden = globalWaiting === 0;
    $('summary-note').textContent = state.activeTag === 'all'
      ? '达到每日目标，连续记录才会延续'
      : '汇总统计当前标签下的习惯，不受筛选影响';

    const list = scope.filter(function (habit) {
      const complete = isComplete(habit, TODAY);
      if (state.filter === 'done') return complete;
      if (state.filter === 'pending') return !complete;
      return true;
    });
    $('habit-grid').innerHTML = list.length ? list.map(habitCard).join('') : emptyState();
    $('filter-hint').textContent = '共 ' + list.length + ' 项';

    document.querySelectorAll('[data-filter]').forEach(function (button) {
      button.classList.toggle('active', button.dataset.filter === state.filter);
    });
    document.querySelectorAll('[data-view]').forEach(function (button) {
      button.classList.toggle('active', button.dataset.view === state.view);
    });

    $('hidden-list').innerHTML = state.hidden.length ? state.hidden.map(hiddenCard).join('') : '<div class="empty"><strong>暂无已隐藏的习惯</strong>隐藏后可以随时恢复。</div>';
    $('hidden-count').textContent = state.hidden.length;
    $('dashboard-view').hidden = state.view !== 'dashboard';
    $('hidden-view').hidden = state.view !== 'hidden';
  }

  /* ---------- 通用弹层 ---------- */
  function openModal(modal) {
    modal.hidden = false;
  }
  function closeModals() {
    document.querySelectorAll('.modal-backdrop').forEach(function (modal) { modal.hidden = true; });
    state.editingHabitId = null;
    state.editingTagId = null;
    state.assignHabitId = null;
    state.makeupHabitId = null;
    state.deletingTagId = null;
    state.confirm = null;
  }
  let toastTimer = null;
  function toast(message) {
    const el = $('toast');
    window.clearTimeout(toastTimer);
    el.textContent = message;
    el.hidden = false;
    toastTimer = window.setTimeout(function () { el.hidden = true; }, 2400);
  }
  function findHabit(id) {
    return state.habits.find(function (habit) { return habit.id === id; }) ||
      state.hidden.find(function (habit) { return habit.id === id; });
  }
  function nameExists(name, exceptId) {
    const key = normalizeName(name);
    return state.habits.concat(state.hidden).some(function (habit) {
      return habit.id !== exceptId && normalizeName(habit.name) === key;
    });
  }

  /* ---------- 新增/编辑习惯 ---------- */
  function fillTagSelect(selectedId, lockTagId) {
    const select = $('habit-tag');
    const options = ['<option value="">未分类</option>'].concat(state.tags.map(function (tag) {
      return '<option value="' + tag.id + '">' + escapeHTML(tag.name) + '</option>';
    }));
    select.innerHTML = options.join('');
    select.value = selectedId || '';
    if (lockTagId) {
      select.value = lockTagId;
      select.disabled = true;
      $('tag-hint').textContent = '在「' + (state.tags.find(function (t) { return t.id === lockTagId; }) || {}).name + '」下创建，标签不可修改';
    } else {
      select.disabled = false;
      $('tag-hint').textContent = '可留空，留空归入未分类';
    }
  }

  function openHabitModal(mode, habitId) {
    if (mode === 'add' && state.habits.length >= MAX_VISIBLE) {
      toast('未隐藏习惯已达 10 个，请先隐藏或删除一个');
      return;
    }
    state.editingHabitId = mode === 'edit' ? habitId : null;
    $('habit-modal-title').textContent = mode === 'edit' ? '编辑习惯' : '新增习惯';
    $('habit-submit').textContent = mode === 'edit' ? '保存修改' : '创建习惯';
    $('name-hint').classList.remove('error');
    $('name-hint').textContent = '同一账号下名称不可重复';
    const habit = mode === 'edit' ? findHabit(habitId) : null;
    $('habit-name').value = habit ? habit.name : '';
    $('habit-target').value = habit ? habit.target : 1;
    const lockedTag = !habit && state.activeTag !== 'all' && state.activeTag !== 'none' ? state.activeTag : null;
    fillTagSelect(habit ? habit.tagId : lockedTag, lockedTag);
    openModal($('habit-modal'));
    $('habit-name').focus();
  }

  $('habit-form').addEventListener('submit', function (event) {
    event.preventDefault();
    const name = $('habit-name').value.trim();
    const target = Number($('habit-target').value);
    const tagId = $('habit-tag').value || null;
    if (!name) {
      $('name-hint').classList.add('error');
      $('name-hint').textContent = '请输入习惯名称';
      return;
    }
    if (nameExists(name, state.editingHabitId)) {
      $('name-hint').classList.add('error');
      $('name-hint').textContent = '已存在同名习惯，请换一个名称';
      return;
    }
    if (!Number.isInteger(target) || target < 1) return;

    if (state.editingHabitId) {
      const habit = findHabit(state.editingHabitId);
      habit.name = name;
      habit.target = target;
      habit.tagId = tagId;
      let rec = habit.days[dateKey(TODAY)];
      if (rec && rec.count > target) {
        rec.count = target;
        rec.makeup = Math.min(rec.makeup, target);
      }
      toast('习惯已更新');
    } else {
      const id = Date.now();
      state.habits.push({
        id: id,
        name: name,
        target: target,
        tagId: tagId,
        icon: 'leaf',
        days: { [dateKey(TODAY)]: { count: 0, makeup: 0 } }
      });
      toast('习惯已创建');
    }
    closeModals();
    state.view = 'dashboard';
    render();
  });

  $('target-minus').addEventListener('click', function () {
    const input = $('habit-target');
    input.value = Math.max(1, Number(input.value || 1) - 1);
  });
  $('target-plus').addEventListener('click', function () {
    const input = $('habit-target');
    input.value = Math.min(99, Math.max(1, Number(input.value || 0) + 1));
  });

  /* ---------- 标签：新增/编辑 ---------- */
  function openTagModal(mode, tagId) {
    if (mode === 'add' && state.tags.length >= MAX_TAGS) {
      toast('最多只能创建 5 个标签');
      return;
    }
    state.editingTagId = mode === 'edit' ? tagId : null;
    const tag = mode === 'edit' ? state.tags.find(function (item) { return item.id === tagId; }) : null;
    $('tag-modal-title').textContent = mode === 'edit' ? '编辑标签' : '新增标签';
    $('tag-submit').textContent = mode === 'edit' ? '保存修改' : '创建标签';
    $('tag-name').value = tag ? tag.name : '';
    $('tag-name-hint').classList.remove('error');
    $('tag-name-hint').textContent = '最多 5 个标签，名称不可重复';
    openModal($('tag-modal'));
    $('tag-name').focus();
  }

  $('tag-form').addEventListener('submit', function (event) {
    event.preventDefault();
    const name = $('tag-name').value.trim();
    const hint = $('tag-name-hint');
    if (!name) {
      hint.classList.add('error');
      hint.textContent = '请输入标签名称';
      return;
    }
    if (name === '全部标签' || name === '未分类') {
      hint.classList.add('error');
      hint.textContent = '该名称为系统保留名称';
      return;
    }
    const duplicated = state.tags.some(function (tag) {
      return tag.id !== state.editingTagId && normalizeName(tag.name) === normalizeName(name);
    });
    if (duplicated) {
      hint.classList.add('error');
      hint.textContent = '已存在同名标签';
      return;
    }
    if (state.editingTagId) {
      const tag = state.tags.find(function (item) { return item.id === state.editingTagId; });
      tag.name = name;
      toast('标签已改名，习惯自动跟随');
    } else {
      state.tags.push({ id: 't' + Date.now(), name: name });
      toast('标签已创建');
    }
    closeModals();
    render();
  });

  /* ---------- 标签：删除 ---------- */
  function openTagDelete(tagId) {
    const tag = state.tags.find(function (item) { return item.id === tagId; });
    if (!tag) return;
    state.deletingTagId = tagId;
    const count = habitsOfTag(tagId).length;
    $('tag-delete-text').innerHTML = '将删除标签 <strong>' + escapeHTML(tag.name) + '</strong>，该标签下有 <strong>' + count + '</strong> 个习惯。';
    document.querySelectorAll('input[name="tag-delete-mode"]').forEach(function (radio) { radio.checked = false; });
    openModal($('tag-delete-modal'));
  }

  $('tag-delete-confirm').addEventListener('click', function () {
    const tagId = state.deletingTagId;
    const tag = state.tags.find(function (item) { return item.id === tagId; });
    if (!tag) return;
    const modeInput = document.querySelector('input[name="tag-delete-mode"]:checked');
    const mode = modeInput ? modeInput.value : 'none';
    const affected = habitsOfTag(tagId);

    if (mode === 'hide') {
      let hidden = 0;
      let skipped = 0;
      affected.forEach(function (habit) {
        if (state.hidden.length >= MAX_HIDDEN) { skipped += 1; return; }
        state.habits = state.habits.filter(function (item) { return item.id !== habit.id; });
        state.hidden.push(habit);
        hidden += 1;
      });
      toast(skipped ? '已隐藏 ' + hidden + ' 个习惯，' + skipped + ' 个超过上限未处理' : '标签已删除，' + hidden + ' 个习惯已隐藏');
    } else if (mode === 'delete') {
      state.habits = state.habits.filter(function (habit) { return habit.tagId !== tagId; });
      toast('标签与 ' + affected.length + ' 个习惯已删除，无法恢复');
    } else {
      state.habits.forEach(function (habit) {
        if (habit.tagId === tagId) habit.tagId = null;
      });
      toast('标签已删除，习惯转入未分类');
    }

    state.tags = state.tags.filter(function (item) { return item.id !== tagId; });
    if (state.activeTag === tagId) state.activeTag = 'all';
    closeModals();
    render();
  });

  /* ---------- 标签：给习惯设置 ---------- */
  function openTagAssign(habitId) {
    const habit = findHabit(habitId);
    if (!habit) return;
    state.assignHabitId = habitId;
    $('tag-assign-text').innerHTML = '为 <strong>' + escapeHTML(habit.name) + '</strong> 选择标签';
    const rows = ['<label class="option-row"><input type="radio" name="tag-assign-value" value=""' + (!habit.tagId ? ' checked' : '') + '><span>未分类</span></label>'];
    state.tags.forEach(function (tag) {
      rows.push('<label class="option-row"><input type="radio" name="tag-assign-value" value="' + tag.id + '"' + (habit.tagId === tag.id ? ' checked' : '') + '><span>' + escapeHTML(tag.name) + '</span></label>');
    });
    $('tag-assign-list').innerHTML = rows.join('');
    openModal($('tag-assign-modal'));
  }

  $('tag-assign-save').addEventListener('click', function () {
    const habit = findHabit(state.assignHabitId);
    if (!habit) return;
    const picked = document.querySelector('input[name="tag-assign-value"]:checked');
    habit.tagId = picked && picked.value ? picked.value : null;
    closeModals();
    render();
    toast('标签已更新');
  });

  /* ---------- 补打卡日历 ---------- */
  function openMakeup(habitId) {
    state.makeupHabitId = habitId;
    renderMakeup();
    openModal($('makeup-modal'));
  }

  function renderMakeup() {
    const habit = findHabit(state.makeupHabitId);
    if (!habit) return;
    const yestCount = recordOf(habit, YESTERDAY).count;
    $('makeup-text').innerHTML = '<strong>' + escapeHTML(habit.name) + '</strong> · 每日 ' + habit.target + ' 次 · 昨天 ' + yestCount + '/' + habit.target;
    $('cal-month').textContent = YESTERDAY.getFullYear() + ' 年 ' + (YESTERDAY.getMonth() + 1) + ' 月';

    const first = new Date(YESTERDAY.getFullYear(), YESTERDAY.getMonth(), 1);
    const daysInMonth = new Date(YESTERDAY.getFullYear(), YESTERDAY.getMonth() + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < first.getDay(); i++) cells.push('<div class="cal-cell is-empty"></div>');

    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(YESTERDAY.getFullYear(), YESTERDAY.getMonth(), day);
      const rec = recordOf(habit, date);
      const isYest = sameDay(date, YESTERDAY);
      const isToday = sameDay(date, TODAY);
      const classes = ['cal-cell'];
      if (isYest) classes.push('is-yesterday');
      else if (isToday) classes.push('is-today');
      else if (date < YESTERDAY) classes.push('is-past');
      else classes.push('is-future');

      const dots = [];
      const normal = Math.max(0, rec.count - rec.makeup);
      const shown = Math.min(habit.target, 6);
      for (let i = 0; i < shown; i++) {
        if (i < normal) dots.push('<i class="dot-fill"></i>');
        else if (i < rec.count) dots.push('<i class="dot-makeup"></i>');
        else dots.push('<i class="dot-empty"></i>');
      }
      if (habit.target > shown) dots.push('<i class="dot-empty"></i>');
      const disabled = !isYest || rec.count >= habit.target;
      cells.push('<button class="' + classes.join(' ') + '" data-makeup-day="' + (isYest ? 'yesterday' : '') + '"' +
        (disabled ? ' disabled' : '') + ' title="' + (isYest ? '补签昨天' : '仅昨天可补签') + '">' +
        '<span>' + day + '</span><span class="cal-dots">' + dots.join('') + '</span></button>');
    }
    $('cal-grid').innerHTML = cells.join('');
  }

  $('cal-grid').addEventListener('click', function (event) {
    const cell = event.target.closest('[data-makeup-day]');
    if (!cell || cell.disabled || !cell.dataset.makeupDay) return;
    const habit = findHabit(state.makeupHabitId);
    if (!habit) return;
    const key = dateKey(YESTERDAY);
    const rec = habit.days[key] || { count: 0, makeup: 0 };
    if (rec.count >= habit.target) return;
    rec.count += 1;
    rec.makeup += 1;
    habit.days[key] = rec;
    renderMakeup();
    render();
    toast(rec.count === habit.target ? '昨天已补满，连续记录已更新' : '已补签 1 次');
  });

  /* ---------- 隐藏 / 删除确认 ---------- */
  function openConfirm(type, habitId) {
    const habit = findHabit(habitId);
    if (!habit) return;
    state.confirm = { type: type, id: habitId };
    const isDelete = type === 'delete';
    $('confirm-title').textContent = isDelete ? '删除习惯' : '隐藏习惯';
    $('confirm-text').innerHTML = isDelete
      ? '<strong>' + escapeHTML(habit.name) + '</strong> 及其历史打卡记录将不再展示，且无法恢复。'
      : '<strong>' + escapeHTML(habit.name) + '</strong> 将移至已隐藏列表，历史记录保留，可随时恢复。';
    const action = $('confirm-action');
    action.textContent = isDelete ? '确认删除' : '确认隐藏';
    action.className = isDelete ? 'btn btn-danger' : 'btn btn-primary';
    openModal($('confirm-modal'));
  }

  $('confirm-action').addEventListener('click', function () {
    if (!state.confirm) return;
    const action = state.confirm;
    if (action.type === 'hide') {
      if (state.hidden.length >= MAX_HIDDEN) {
        closeModals();
        toast('已隐藏习惯已达 20 个，暂时无法隐藏');
        return;
      }
      const index = state.habits.findIndex(function (habit) { return habit.id === action.id; });
      if (index >= 0) state.hidden.push(state.habits.splice(index, 1)[0]);
      toast('习惯已隐藏，可随时恢复');
    } else {
      state.habits = state.habits.filter(function (habit) { return habit.id !== action.id; });
      state.hidden = state.hidden.filter(function (habit) { return habit.id !== action.id; });
      toast('习惯已删除');
    }
    closeModals();
    render();
  });

  /* ---------- 交互绑定 ---------- */
  document.addEventListener('click', function (event) {
    const filterButton = event.target.closest('[data-filter]');
    if (filterButton) {
      state.filter = filterButton.dataset.filter;
      render();
      return;
    }
    const viewButton = event.target.closest('[data-view]');
    if (viewButton) {
      state.view = viewButton.dataset.view;
      render();
      return;
    }
    if (event.target.closest('[data-open-add]')) {
      openHabitModal('add');
      return;
    }
    const selectTag = event.target.closest('[data-select-tag]');
    if (selectTag) {
      state.activeTag = selectTag.dataset.selectTag;
      state.view = 'dashboard';
      render();
      return;
    }
    const editTag = event.target.closest('[data-edit-tag]');
    if (editTag) {
      openTagModal('edit', editTag.dataset.editTag);
      return;
    }
    const deleteTag = event.target.closest('[data-delete-tag]');
    if (deleteTag) {
      openTagDelete(deleteTag.dataset.deleteTag);
      return;
    }
    if (event.target.closest('#add-tag-btn')) {
      openTagModal('add');
      return;
    }
    if (event.target.closest('#tag-group-toggle')) {
      state.tagsCollapsed = !state.tagsCollapsed;
      renderNavTags();
      return;
    }
    const checkin = event.target.closest('[data-checkin]');
    if (checkin) {
      const habit = findHabit(Number(checkin.dataset.checkin));
      if (habit) {
        const key = dateKey(TODAY);
        const rec = habit.days[key] || { count: 0, makeup: 0 };
        if (rec.count < habit.target) {
          rec.count += 1;
          habit.days[key] = rec;
          if (rec.count === habit.target) toast('「' + habit.name + '」今日已完成');
          render();
        }
      }
      return;
    }
    const cancel = event.target.closest('[data-cancel]');
    if (cancel) {
      const habit = findHabit(Number(cancel.dataset.cancel));
      if (habit) {
        const key = dateKey(TODAY);
        const rec = habit.days[key];
        if (rec && rec.count > 0) {
          rec.count -= 1;
          render();
        }
      }
      return;
    }
    const menuTrigger = event.target.closest('[data-menu]');
    if (menuTrigger) {
      const id = Number(menuTrigger.dataset.menu);
      state.openMenuId = state.openMenuId === id ? null : id;
      render();
      return;
    }
    const act = event.target.closest('[data-act]');
    if (act) {
      const id = Number(act.dataset.id);
      state.openMenuId = null;
      if (act.dataset.act === 'makeup') openMakeup(id);
      else if (act.dataset.act === 'edit') openHabitModal('edit', id);
      else if (act.dataset.act === 'hide') openConfirm('hide', id);
      else if (act.dataset.act === 'delete') openConfirm('delete', id);
      else if (act.dataset.act === 'tag') openTagAssign(id);
      return;
    }
    const restore = event.target.closest('[data-restore]');
    if (restore) {
      const id = Number(restore.dataset.restore);
      if (state.habits.length >= MAX_VISIBLE) {
        toast('未隐藏习惯已达 10 个，暂时无法恢复');
        return;
      }
      const index = state.hidden.findIndex(function (habit) { return habit.id === id; });
      if (index >= 0) state.habits.push(state.hidden.splice(index, 1)[0]);
      render();
      toast('习惯已恢复');
      return;
    }
    if (event.target.closest('[data-close]')) {
      closeModals();
      return;
    }
    if (!event.target.closest('.menu-wrap')) {
      if (state.openMenuId !== null) {
        state.openMenuId = null;
        render();
      }
    }
  });

  document.querySelectorAll('.modal-backdrop').forEach(function (modal) {
    modal.addEventListener('click', function (event) {
      if (event.target === modal) closeModals();
    });
  });

  $('account-btn').addEventListener('click', function () {
    const menu = $('account-menu');
    const open = menu.hidden;
    menu.hidden = !open;
    this.setAttribute('aria-expanded', String(open));
  });
  $('logout-btn').addEventListener('click', function () {
    $('account-menu').hidden = true;
    $('app-view').hidden = true;
    $('auth-view').hidden = false;
    showAuth('login');
  });
  function showAuth(panel) {
    $('login-panel').hidden = panel !== 'login';
    $('register-panel').hidden = panel !== 'register';
  }
  document.querySelectorAll('[data-auth]').forEach(function (button) {
    button.addEventListener('click', function () { showAuth(button.dataset.auth); });
  });
  function enterApp(event) {
    event.preventDefault();
    $('auth-view').hidden = true;
    $('app-view').hidden = false;
    render();
  }
  $('login-form').addEventListener('submit', enterApp);
  $('register-form').addEventListener('submit', enterApp);

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    const openModalEl = Array.prototype.find.call(document.querySelectorAll('.modal-backdrop'), function (modal) { return !modal.hidden; });
    if (openModalEl) closeModals();
    if (state.openMenuId !== null) {
      state.openMenuId = null;
      render();
    }
    $('account-menu').hidden = true;
  });

  initData();
  render();
})();
