(() => {
  const MAX_CHARS = 50000;
  const MAX_SEGMENTS = 200;
  const MAX_SEGMENT_CHARS = 1800;
  const CRITERIA = {
    accuracy: ['Chính xác nghĩa', 30],
    lexis: ['Từ vựng theo nghĩa', 20],
    collocation: ['Kết hợp từ và văn phong', 15],
    fluency: ['Ngữ pháp và độ tự nhiên', 25],
    completeness: ['Đầy đủ', 10],
  };
  const GENRES = ['Báo chí', 'Học thuật / kỹ thuật', 'Kinh doanh', 'Văn chương', 'Đời thường'];
  const draft = { source: '', sourceExpanded: false, mode: 'p', genre: 'Đời thường', segments: [], currentIndex: 0, segmentResults: [], addedVocab: {}, stage: 'source', result: null, error: '', notice: '', progress: '', busy: false };

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));

  function splitByLength(text, limit) {
    const chunks = [];
    let remaining = text.trim();
    while (remaining.length > limit) {
      let cut = remaining.lastIndexOf(' ', limit);
      if (cut < limit * 0.6) cut = limit;
      chunks.push(remaining.slice(0, cut).trim());
      remaining = remaining.slice(cut).trim();
    }
    if (remaining) chunks.push(remaining);
    return chunks;
  }

  function splitLongParagraph(paragraph) {
    if (paragraph.length <= MAX_SEGMENT_CHARS) return [paragraph];
    const chunks = [];
    let current = '';
    for (const sentence of paragraph.split(/(?<=[.!?])\s+/)) {
      if (sentence.length > MAX_SEGMENT_CHARS) {
        if (current) chunks.push(current);
        chunks.push(...splitByLength(sentence, MAX_SEGMENT_CHARS));
        current = '';
      } else if (current && current.length + sentence.length + 1 > MAX_SEGMENT_CHARS) {
        chunks.push(current);
        current = sentence;
      } else {
        current = current ? `${current} ${sentence}` : sentence;
      }
    }
    if (current) chunks.push(current);
    return chunks;
  }

  function loadMammoth() {
    if (window.mammoth) return Promise.resolve(window.mammoth);
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js';
      script.onload = () => window.mammoth ? resolve(window.mammoth) : reject(new Error('Không tải được bộ đọc .docx.'));
      script.onerror = () => reject(new Error('Không tải được bộ đọc .docx.'));
      document.head.appendChild(script);
    });
  }

  class TranslationChecker extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.addEventListener('input', event => this.handleInput(event));
      this.shadowRoot.addEventListener('change', event => this.handleChange(event));
      this.shadowRoot.addEventListener('click', event => this.handleClick(event));
    }

    connectedCallback() {
      this.render();
    }

    handleInput(event) {
      if (event.target.id === 'source') draft.source = event.target.value;
      if (event.target.matches('[data-translation]')) {
        const index = Number(event.target.dataset.translation);
        const segment = draft.segments[index];
        if (segment && segment.vi !== event.target.value) {
          segment.vi = event.target.value;
          draft.segmentResults[index] = null;
        }
      }
    }

    async handleChange(event) {
      if (event.target.id === 'sourceFile' && event.target.files?.[0]) {
        try {
          const file = event.target.files[0];
          if (!/\.(txt|md|docx)$/i.test(file.name)) throw new Error('Chỉ hỗ trợ tệp .txt, .md hoặc .docx.');
          if (/\.docx$/i.test(file.name)) {
            const mammoth = await loadMammoth();
            const content = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
            draft.source = content.value;
          } else {
            draft.source = await file.text();
          }
          draft.error = '';
        } catch (error) {
          draft.error = error.message || 'Không đọc được tệp.';
        }
        this.render();
      }
      if (event.target.id === 'splitMode') draft.mode = event.target.value;
      if (event.target.id === 'genre') draft.genre = event.target.value;
    }

    async handleClick(event) {
      const button = event.target.closest('[data-action]');
      if (!button || draft.busy) return;
      const action = button.dataset.action;
      if (action === 'split') this.splitSource();
      if (action === 'resume') {
        draft.stage = 'translate';
        this.render();
      }
      if (action === 'back') {
        draft.stage = 'source';
        draft.error = '';
        this.render();
      }
      if (action === 'grade') await this.grade();
      if (action === 'previous') {
        draft.currentIndex = Math.max(0, draft.currentIndex - 1);
        draft.error = '';
        this.render();
      }
      if (action === 'next') {
        draft.currentIndex = Math.min(draft.segments.length - 1, draft.currentIndex + 1);
        draft.error = '';
        this.render();
      }
      if (action === 'finish') this.finish();
      if (action === 'add-vocab') this.addVocab(button);
      if (action === 'edit') {
        draft.stage = 'translate';
        draft.result = null;
        draft.currentIndex = 0;
        this.render();
      }
      if (action === 'reset') {
        Object.assign(draft, { source: '', sourceExpanded: false, mode: 'p', genre: 'Đời thường', segments: [], currentIndex: 0, segmentResults: [], addedVocab: {}, stage: 'source', result: null, error: '', notice: '', progress: '', busy: false });
        this.render();
      }
      if (action === 'toggle-source-size') {
        draft.sourceExpanded = !draft.sourceExpanded;
        this.render();
      }
      if (action === 'copy-revision') await this.copyRevision();
      if (action === 'download-revision') this.downloadRevision();
    }

    splitSource() {
      draft.error = '';
      const source = draft.source.replace(/\r/g, '').trim();
      if (!source) draft.error = 'Hãy tải lên hoặc dán văn bản tiếng Anh.';
      else if (source.length > MAX_CHARS) draft.error = `Văn bản quá dài (${source.length}/${MAX_CHARS} ký tự).`;
      else {
        let parts = draft.mode === 'p'
          ? source.split(/\n\s*\n+/)
            .map(part => part.trim()).filter(Boolean).flatMap(splitLongParagraph)
          : source.replace(/\n+/g, ' ').split(/(?<=[.!?])\s+(?=[\p{Lu}"“])/u)
            .flatMap(part => splitByLength(part, MAX_SEGMENT_CHARS));
        if (parts.length > MAX_SEGMENTS) draft.error = `Quá ${MAX_SEGMENTS} đoạn, hãy rút gọn văn bản.`;
        else {
          draft.segments = parts.map(en => ({ en, vi: '' }));
          draft.stage = 'translate';
          draft.currentIndex = 0;
          draft.segmentResults = Array(parts.length).fill(null);
          draft.addedVocab = {};
          draft.result = null;
          draft.notice = '';
        }
      }
      this.render();
    }

    async grade() {
      draft.error = '';
      const segment = draft.segments[draft.currentIndex];
      const translation = segment?.vi.trim();
      if (!segment || !translation) {
        draft.error = 'Hãy dịch đoạn đang hiển thị trước khi chấm.';
        this.render();
        return;
      }
      if (segment.en.length > MAX_CHARS || translation.length > MAX_CHARS) {
        draft.error = `Đoạn đang dịch vượt quá ${MAX_CHARS.toLocaleString('vi-VN')} ký tự.`;
        this.render();
        return;
      }

      draft.busy = true;
      draft.notice = '';
      draft.progress = `Đang chấm đoạn ${draft.currentIndex + 1}/${draft.segments.length}...`;
      try {
        if (typeof window.getTranslationAccessToken !== 'function') {
          throw new Error('Trang web chưa cấu hình xác thực Supabase cho tính năng này.');
        }
        const accessToken = await window.getTranslationAccessToken();
        if (!accessToken) throw new Error('Hãy đăng nhập trong phần Settings trước khi chấm bài.');
        this.render();
        const response = await fetch(this.getAttribute('data-api-url') || '/api/grade-translation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({
            genre: draft.genre,
            segments: [{ i: draft.currentIndex, en: segment.en, vi: translation }],
          }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Không thể chấm bài.');
        draft.segmentResults[draft.currentIndex] = result;
        draft.notice = `Đã chấm đoạn ${draft.currentIndex + 1}/${draft.segments.length}. Xem góp ý bên dưới rồi chuyển tiếp.`;
      } catch (error) {
        draft.error = `Không chấm được: ${error.message || 'lỗi mạng'}`;
      } finally {
        draft.busy = false;
        draft.progress = '';
        this.render();
      }
    }

    finish() {
      const results = draft.segmentResults;
      const missing = results.filter(result => !result).length;
      if (missing) {
        draft.error = `Còn ${missing} đoạn chưa chấm. Hãy chấm hết các đoạn trước khi xem tổng kết.`;
        this.render();
        return;
      }
      const scores = Object.fromEntries(Object.keys(CRITERIA).map(key => [
        key,
        Math.round(results.reduce((sum, result) => sum + Number(result.scores[key] || 0), 0) / results.length),
      ]));
      draft.result = {
        scores,
        summary: `Đã chấm đủ ${results.length} đoạn.`,
        segments: results.flatMap(result => result.segments || []).sort((a, b) => a.i - b.i),
        vocab: results.flatMap(result => result.vocab || []).slice(0, 40),
        tip: [...new Set(results.map(result => result.tip).filter(Boolean))].slice(0, 5).join(' '),
      };
      draft.stage = 'results';
      draft.error = '';
      this.render();
    }

    addVocab(button) {
      const source = button.dataset.vocabScope === 'summary'
        ? draft.result?.vocab
        : draft.segmentResults[draft.currentIndex]?.vocab;
      const word = source?.[Number(button.dataset.vocabIndex)];
      const key = String(word?.word || '').trim().toLowerCase();
      if (!key) {
        draft.error = 'Không tìm thấy từ cần thêm.';
        this.render();
        return;
      }
      if (draft.addedVocab[key]) return;
      if (typeof window.addTranslationVocabularyWord !== 'function') {
        draft.error = 'Trang web chưa kết nối chức năng Vocabulary.';
        this.render();
        return;
      }
      try {
        const result = window.addTranslationVocabularyWord(word);
        draft.addedVocab[key] = result.status;
        draft.notice = result.message;
        draft.error = '';
      } catch (error) {
        draft.error = error.message || 'Không thêm được từ vào Vocabulary.';
      }
      this.render();
    }

    revisedText() {
      return (draft.result?.segments || [])
        .slice()
        .sort((a, b) => a.i - b.i)
        .map(segment => segment.revised || '')
        .filter(Boolean)
        .join('\n\n');
    }

    async copyRevision() {
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Trình duyệt không hỗ trợ sao chép tự động.');
        await navigator.clipboard.writeText(this.revisedText());
        draft.notice = 'Đã sao chép bản chỉnh sửa gợi ý.';
        draft.error = '';
      } catch (error) {
        draft.error = error.message || 'Không sao chép được bản dịch.';
      }
      this.render();
    }

    downloadRevision() {
      const blob = new Blob([this.revisedText()], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'ban-dich-goi-y.txt';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    render() {
      const styles = `
        :host{--tx:#1f2328;--mu:#6b7280;--bg:#fff;--soft:#faf8f4;--bd:#e5e0d6;--ac:#7c5cff;--acbg:#f1edff;--ok:#15803d;--bad:#b91c1c;--wa:#a16207;display:block;color:var(--tx);font:15px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
        :host-context([data-theme="dark"]){--tx:#e8e6e1;--mu:#9aa0a8;--bg:#20242a;--soft:#16181c;--bd:#33383f;--ac:#a891ff;--acbg:#302753;--ok:#4ade80;--bad:#f87171;--wa:#facc15}
        *{box-sizing:border-box}.card{background:var(--bg);border:1px solid var(--bd);border-radius:14px;padding:16px;margin-bottom:12px}
        h2{font-size:1.2rem;margin:0 0 4px}h3{font-size:1rem;margin:16px 0 8px}.muted{color:var(--mu);font-size:.88rem}
        textarea,select,input[type=file]{width:100%;font:inherit;color:var(--tx);background:var(--soft);border:1px solid var(--bd);border-radius:10px;padding:9px}
        textarea{min-height:110px;resize:vertical}.source-input{min-height:300px}.source-input.expanded{min-height:65vh}.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:10px}
        button{font:inherit;font-weight:650;border:0;border-radius:10px;padding:9px 16px;cursor:pointer;background:var(--ac);color:#fff}
        button.secondary{background:transparent;color:var(--ac);border:1px solid var(--ac)}button:disabled{opacity:.55;cursor:wait}
        .grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;margin-bottom:12px}.source{background:var(--acbg);border-left:4px solid var(--ac);padding:10px 12px;border-radius:8px;white-space:pre-wrap}.revision{border-left:3px solid var(--ok);background:var(--soft);padding:9px 12px;margin-top:8px;border-radius:8px;white-space:pre-wrap}
        .score{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:4px 18px}.bar{height:8px;background:var(--bd);border-radius:6px;overflow:hidden;margin:3px 0 10px}.bar i{display:block;height:100%;background:var(--ac)}
        .big{font-size:2.4rem;font-weight:800;color:var(--ac);line-height:1}.result-head{display:flex;gap:20px;align-items:center;flex-wrap:wrap}
        .item{border:1px solid var(--bd);border-radius:10px;padding:10px 12px;margin-top:8px}.major{color:var(--bad);font-weight:700}.minor{color:var(--wa);font-weight:700}.ok{color:var(--ok);font-weight:700}
        .tag{display:inline-block;font-size:.72rem;color:var(--mu);border:1px solid var(--bd);border-radius:99px;padding:0 9px;margin-right:6px}
        .quote{text-decoration:line-through}.fix{color:var(--ok);font-weight:600}.error{color:var(--bad);margin-top:8px}.table-wrap{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:.9rem}
        th,td{border-bottom:1px solid var(--bd);padding:7px 8px;text-align:left;vertical-align:top}a{color:var(--ac)}
        @media(max-width:640px){.grid{grid-template-columns:1fr}}
      `;
      const error = draft.error ? `<p class="error" role="alert">${escapeHtml(draft.error)}</p>` : '';
      const notice = draft.notice ? `<p class="muted" role="status">${escapeHtml(draft.notice)}</p>` : '';
      this.shadowRoot.innerHTML = `<style>${styles}</style>${this.content()}${error}${notice}`;
    }

    content() {
      if (draft.result) return this.resultMarkup();
      if (draft.stage === 'translate') {
        const index = draft.currentIndex;
        const segment = draft.segments[index];
        const feedback = draft.segmentResults[index];
        const gradedCount = draft.segmentResults.filter(Boolean).length;
        return `<section class="card"><h2>2. Dịch từng đoạn</h2><p class="muted">${index + 1}/${draft.segments.length} · Đã chấm ${gradedCount}/${draft.segments.length} đoạn</p>
          <div class="grid"><div class="source"><strong>Nguyên bản · Đoạn ${index + 1}</strong><div>${escapeHtml(segment.en)}</div></div>
          <textarea data-translation="${index}" aria-label="Bản dịch đoạn ${index + 1}" placeholder="Bản dịch tiếng Việt" ${draft.busy ? 'disabled' : ''}>${escapeHtml(segment.vi)}</textarea></div>
          <div class="row"><button class="secondary" data-action="previous" ${index === 0 || draft.busy ? 'disabled' : ''}>← Đoạn trước</button>
          <button data-action="grade" ${draft.busy ? 'disabled' : ''}>${draft.busy ? 'Đang chấm...' : feedback ? 'Chấm lại đoạn này' : 'Chấm đoạn này'}</button>
          ${index < draft.segments.length - 1 ? `<button class="secondary" data-action="next" ${draft.busy ? 'disabled' : ''}>Đoạn tiếp theo →</button>` : `<button class="secondary" data-action="finish" ${draft.busy ? 'disabled' : ''}>Xem tổng kết</button>`}
          <button class="secondary" data-action="back" ${draft.busy ? 'disabled' : ''}>Về trang 1</button></div>
          ${draft.progress ? `<p class="muted">${escapeHtml(draft.progress)}</p>` : ''}
          ${feedback ? this.currentFeedbackMarkup(feedback) : ''}</section>`;
      }
      return `<section class="card"><h2>1. Tải lên hoặc dán bài tiếng Anh</h2><p class="muted">Hỗ trợ .txt, .md, .docx hoặc dán trực tiếp. Tối đa ${MAX_CHARS.toLocaleString('vi-VN')} ký tự và ${MAX_SEGMENTS} đoạn sau khi tự tách.</p>
        <input id="sourceFile" type="file" accept=".txt,.md,.docx">
        <textarea id="source" class="source-input ${draft.sourceExpanded ? 'expanded' : ''}" placeholder="...hoặc dán bài báo / văn bản tiếng Anh dài vào đây">${escapeHtml(draft.source)}</textarea>
        <div class="row"><select id="splitMode" aria-label="Cách tách văn bản"><option value="p" ${draft.mode === 'p' ? 'selected' : ''}>Tách theo đoạn</option><option value="s" ${draft.mode === 's' ? 'selected' : ''}>Tách theo câu</option></select>
        <select id="genre" aria-label="Thể loại văn bản">${GENRES.map(genre => `<option ${draft.genre === genre ? 'selected' : ''}>${escapeHtml(genre)}</option>`).join('')}</select>
        <button class="secondary" data-action="toggle-source-size">${draft.sourceExpanded ? 'Thu gọn ô nhập' : 'Mở rộng ô nhập'}</button><button data-action="split">Tách đoạn và bắt đầu dịch</button>
        ${draft.segments.length ? '<button class="secondary" data-action="resume">Quay lại bản dịch đang làm</button>' : ''}</div></section>`;
    }

    currentFeedbackMarkup(result) {
      const score = Object.entries(CRITERIA).reduce((sum, [key, [, max]]) => {
        return sum + Math.max(0, Math.min(max, Math.round(Number(result.scores?.[key]) || 0)));
      }, 0);
      return `<div><h3>Kết quả đoạn ${draft.currentIndex + 1} · ${score}/100</h3>
        <p>${escapeHtml(result.summary)}</p>${this.segmentMarkup(result.segments || [])}
        ${result.vocab?.length ? `<h3>Từ mới trong đoạn</h3>${this.vocabMarkup(result.vocab, 'current')}` : ''}
        ${result.tip ? `<p class="muted">Luyện thêm: ${escapeHtml(result.tip)}</p>` : ''}</div>`;
    }

    segmentMarkup(items) {
      return items.map(item => {
        const index = Number(item.i);
        const source = draft.segments[index];
        if (!source) return '';
        const issues = (item.issues || []).map(issue => {
          const severity = ['major', 'minor', 'ok'].includes(issue.severity) ? issue.severity : 'minor';
          const severityLabel = { major: 'Lỗi nặng', minor: 'Lỗi nhẹ', ok: 'Tốt' }[severity];
          return `<div style="margin-top:7px"><span class="${severity}">${severityLabel}</span> <span class="tag">${escapeHtml(issue.type)}</span>
            ${issue.quote ? `<div><span class="${severity === 'ok' ? 'fix' : 'quote'}">${escapeHtml(issue.quote)}</span>${issue.fix && severity !== 'ok' ? ` → <span class="fix">${escapeHtml(issue.fix)}</span>` : ''}</div>` : ''}
            ${issue.why ? `<div>${escapeHtml(issue.why)}</div>` : ''}</div>`;
        }).join('');
        return `<div class="item"><div class="muted">Đoạn ${index + 1}: ${escapeHtml(source.en.slice(0, 240))}${source.en.length > 240 ? '…' : ''}</div>
          <div class="muted">Bản dịch của bạn: ${escapeHtml(source.vi)}</div>${issues}${item.better ? `<p style="margin:8px 0 0"><strong>Gợi ý:</strong> ${escapeHtml(item.better)}</p>` : ''}
          ${item.revised ? `<div class="revision"><strong>Bản chỉnh sửa gợi ý:</strong><div>${escapeHtml(item.revised)}</div></div>` : ''}</div>`;
      }).join('');
    }

    vocabMarkup(words, scope) {
      const rows = words.map((word, index) => {
        const verdict = ['ok', 'improve', 'wrong'].includes(word.verdict) ? word.verdict : 'improve';
        const label = { ok: 'Đúng', improve: 'Nên chỉnh', wrong: 'Sai nghĩa' }[verdict];
        const key = String(word.word || '').trim().toLowerCase();
        const addedStatus = draft.addedVocab[key];
        const slug = encodeURIComponent(String(word.word || '').toLowerCase().trim().replace(/\s+/g, '-'));
        const addButton = typeof window.addTranslationVocabularyWord === 'function'
          ? `<button class="secondary" data-action="add-vocab" data-vocab-scope="${scope}" data-vocab-index="${index}" ${addedStatus ? 'disabled' : ''}>${addedStatus === 'added' ? 'Đã thêm' : addedStatus === 'existing' ? 'Đã có trong Vocabulary' : '+ Thêm từ mới'}</button>`
          : '';
        return `<tr><td><strong>${escapeHtml(word.word)}</strong><div class="muted">${escapeHtml([word.pos, word.cefr].filter(Boolean).join(' · '))}</div></td>
          <td>${escapeHtml(word.sense)}</td><td>${escapeHtml(word.rendering)}</td><td><span class="${verdict === 'ok' ? 'ok' : verdict === 'wrong' ? 'major' : 'minor'}">${label}</span><div>${escapeHtml(word.note)}</div></td>
          <td><a href="https://dictionary.cambridge.org/dictionary/english/${slug}" target="_blank" rel="noopener noreferrer">Cambridge</a> · <a href="https://www.ldoceonline.com/dictionary/${slug}" target="_blank" rel="noopener noreferrer">Longman</a></td><td>${addButton}</td></tr>`;
      }).join('');
      return `<div class="table-wrap"><table><thead><tr><th>Từ</th><th>Nghĩa trong ngữ cảnh</th><th>Bản dịch</th><th>Đánh giá</th><th>Tra cứu</th><th>Vocabulary</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    }

    resultMarkup() {
      const result = draft.result;
      const scores = result.scores || {};
      let total = 0;
      const scoreMarkup = Object.entries(CRITERIA).map(([key, [label, max]]) => {
        const value = Math.max(0, Math.min(max, Math.round(Number(scores[key]) || 0)));
        total += value;
        return `<div><div>${label}: ${value}/${max}</div><div class="bar"><i style="width:${value / max * 100}%"></i></div></div>`;
      }).join('');
      const segmentMarkup = this.segmentMarkup(result.segments || []);
      const vocab = result.vocab?.length ? this.vocabMarkup(result.vocab, 'summary') : '';
      return `<section class="card"><h2>3. Kết quả</h2><div class="result-head"><div><div class="big">${total}</div><div class="muted">/ 100</div></div><p>${escapeHtml(result.summary)}</p></div>
        <div class="row"><button data-action="copy-revision">Sao chép toàn bộ bản gợi ý</button><button class="secondary" data-action="download-revision">Tải bản gợi ý .txt</button></div>
        <div class="score">${scoreMarkup}</div><h3>Nhận xét từng đoạn</h3>${segmentMarkup || '<p class="muted">Không có nhận xét theo đoạn.</p>'}
        ${vocab ? `<h3>Từ vựng đối chiếu</h3><p class="muted">AI nhận xét theo cách dùng, không tra trực tiếp từ điển. Hãy kiểm chứng qua liên kết.</p>${vocab}` : ''}
        ${result.tip ? `<p><strong>Gợi ý luyện tập:</strong> ${escapeHtml(result.tip)}</p>` : ''}
        <div class="row"><button class="secondary" data-action="edit">Sửa và chấm lại</button><button class="secondary" data-action="reset">Bắt đầu văn bản mới</button></div>
        <p class="muted">Điểm số là phản hồi tham khảo do AI tạo, không thay thế đánh giá của giáo viên.</p></section>`;
    }
  }

  if (!customElements.get('translation-checker')) customElements.define('translation-checker', TranslationChecker);
})();
