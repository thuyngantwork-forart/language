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
  const localDate = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };
  const displayDate = value => value
    ? new Date(`${value}T00:00:00`).toLocaleDateString('vi-VN')
    : '';
  const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const draft = { source: '', sourceExpanded: false, mode: 'p', direction: 'en-vi', title: '', sourceReference: '', translationDate: localDate(), topic: 'Education & Learning', level: 'B1', levelSource: 'estimate', sourceVocabulary: [], showMeanings: true, showSuggestions: true, archiveView: 'table', articleId: '', segments: [], currentIndex: 0, segmentResults: [], extractedVocab: null, addedVocab: {}, selectedVocab: {}, stage: 'source', result: null, error: '', notice: '', progress: '', busy: false };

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

  function estimateArticleLevel(source) {
    const words = source.toLocaleLowerCase().match(/\p{L}+(?:['’-]\p{L}+)*/gu) || [];
    if (!words.length) return 'B1';
    const sentences = source.split(/(?<=[.!?])\s+/).filter(Boolean);
    const averageSentenceLength = words.length / Math.max(1, sentences.length);
    const longWordRatio = words.filter(word => word.replace(/[’'-]/g, '').length >= 8).length / words.length;
    const uniqueWordRatio = new Set(words).size / words.length;
    const complexity = averageSentenceLength * 0.055 + longWordRatio * 6 + Math.max(0, 0.58 - uniqueWordRatio) * 2;
    if (averageSentenceLength <= 7 && complexity < 1.15) return 'A1';
    if (averageSentenceLength <= 11 && complexity < 1.8) return 'A2';
    if (averageSentenceLength <= 17 && complexity < 2.6) return 'B1';
    if (averageSentenceLength <= 23 && complexity < 3.3) return 'B2';
    if (averageSentenceLength <= 30 && complexity < 4.2) return 'C1';
    return 'C2';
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
      this.shadowRoot.addEventListener('mouseup', event => this.captureSourceSelection(event));
      this.shadowRoot.addEventListener('pointerup', event => this.captureSourceSelection(event));
      this.shadowRoot.addEventListener('touchend', event => this.captureSourceSelection(event));
      this.shadowRoot.addEventListener('keyup', event => this.captureSourceSelection(event));
      this.handleSelectionChange = () => this.captureSourceSelection();
    }

    connectedCallback() {
      this.ownerDocument.addEventListener('selectionchange', this.handleSelectionChange);
      this.render();
    }

    disconnectedCallback() {
      this.ownerDocument.removeEventListener('selectionchange', this.handleSelectionChange);
    }

    handleInput(event) {
      if (event.target.id === 'source') {
        if (draft.source !== event.target.value) {
          draft.extractedVocab = null;
          draft.selectedVocab = {};
          draft.levelSource = 'estimate';
        }
        draft.source = event.target.value;
      }
      if (event.target.id === 'articleTitle') draft.title = event.target.value;
      if (event.target.id === 'sourceReference') draft.sourceReference = event.target.value;
      if (event.target.id === 'translationDate') draft.translationDate = event.target.value || localDate();
      if (event.target.id === 'articleTopic') draft.topic = event.target.value;
      if (event.target.id === 'articleLevel') {
        draft.level = event.target.value;
        draft.levelSource = 'manual';
      }
      if (event.target.matches('[data-translation]')) {
        const index = Number(event.target.dataset.translation);
        const segment = draft.segments[index];
        if (segment && segment.translation !== event.target.value) {
          segment.translation = event.target.value;
          draft.segmentResults[index] = null;
          draft.result = null;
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
          draft.extractedVocab = null;
          draft.selectedVocab = {};
          draft.levelSource = 'estimate';
          draft.error = '';
        } catch (error) {
          draft.error = error.message || 'Không đọc được tệp.';
        }
        this.render();
      }
      if (event.target.id === 'splitMode') draft.mode = event.target.value;
      if (event.target.id === 'direction') draft.direction = event.target.value;
      if (event.target.id === 'translationDate') draft.translationDate = event.target.value || localDate();
      if (event.target.id === 'articleLevel') {
        draft.level = event.target.value;
        draft.levelSource = 'manual';
      }
      if (event.target.matches('[data-vocab-select]')) {
        const key = event.target.dataset.vocabKey;
        if (event.target.checked) draft.selectedVocab[key] = true;
        else delete draft.selectedVocab[key];
        this.render();
      }
    }

    async handleClick(event) {
      const vocabularyButton = event.target.closest('[data-vocab-index]');
      if (vocabularyButton && !vocabularyButton.dataset.vocabScope) {
        const tip = vocabularyButton.closest('.vocab-tip');
        const isOpen = tip.classList.contains('open');
        this.shadowRoot.querySelectorAll('.vocab-tip.open').forEach(item => {
          item.classList.remove('open');
          item.querySelector('.vocab-mark')?.setAttribute('aria-expanded', 'false');
        });
        tip.classList.toggle('open', !isOpen);
        vocabularyButton.setAttribute('aria-expanded', String(!isOpen));
        return;
      }
      this.shadowRoot.querySelectorAll('.vocab-tip.open').forEach(item => {
        item.classList.remove('open');
        item.querySelector('.vocab-mark')?.setAttribute('aria-expanded', 'false');
      });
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
      if (action === 'grade') {
        const index = Number(button.dataset.segmentIndex);
        if (Number.isInteger(index)) draft.currentIndex = index;
        await this.grade(Number.isInteger(index) ? index : draft.currentIndex);
      }
      if (action === 'extract-vocabulary') await this.extractVocabulary();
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
      if (action === 'add-source-selection') this.addSourceSelection(button.dataset.selectedText);
      if (action === 'remove-source-word') this.removeSourceWord(Number(button.dataset.sourceWordIndex));
      if (action === 'add-topic') {
        window.addVocabularyTopic?.('articleTopic', topic => {
          draft.topic = topic;
          this.render();
        });
      }
      if (action === 'remove-topic' && draft.topic) {
        window.deleteVocabularyTopic?.(encodeURIComponent(draft.topic), () => {
          draft.topic = window.vocabularyTopicOptions?.()[0] || '';
        });
      }
      if (action === 'archive-view') {
        draft.archiveView = button.dataset.view === 'gallery' ? 'gallery' : 'table';
        this.render();
      }
      if (action === 'edit') {
        draft.stage = 'translate';
        draft.result = null;
        draft.currentIndex = 0;
        this.render();
      }
      if (action === 'reset') {
        Object.assign(draft, { source: '', sourceExpanded: false, mode: 'p', title: '', sourceReference: '', translationDate: localDate(), topic: 'Education & Learning', level: 'B1', levelSource: 'estimate', sourceVocabulary: [], articleId: '', segments: [], currentIndex: 0, segmentResults: [], extractedVocab: null, addedVocab: {}, selectedVocab: {}, stage: 'source', result: null, error: '', notice: '', progress: '', busy: false });
        this.render();
      }
      if (action === 'toggle-source-size') {
        draft.sourceExpanded = !draft.sourceExpanded;
        this.render();
      }
      if (action === 'toggle-meanings') {
        draft.showMeanings = !draft.showMeanings;
        this.render();
      }
      if (action === 'toggle-suggestions') {
        draft.showSuggestions = !draft.showSuggestions;
        this.render();
      }
      if (action === 'print') window.print();
      if (action === 'copy-revision') await this.copyRevision();
      if (action === 'save-article') this.saveArticle();
      if (action === 'open-article') this.openArticle(button.dataset.articleId);
      if (action === 'delete-article') this.deleteArticle(button.dataset.articleId);
      if (action === 'export-word') this.exportWord();
      if (action === 'add-selected-vocab') this.addSelectedVocab(button.dataset.vocabScope);
      if (action === 'new-article') {
        Object.assign(draft, { source: '', title: '', sourceReference: '', translationDate: localDate(), topic: 'Education & Learning', level: 'B1', levelSource: 'estimate', sourceVocabulary: [], articleId: '', segments: [], currentIndex: 0, segmentResults: [], extractedVocab: null, addedVocab: {}, selectedVocab: {}, stage: 'source', result: null, error: '', notice: '' });
        this.render();
      }
    }

    splitSource() {
      draft.error = '';
      const source = draft.source.replace(/\r/g, '').trim();
      if (!source) draft.error = 'Hãy tải lên hoặc dán văn bản nguồn.';
      else if (source.length > MAX_CHARS) draft.error = `Văn bản quá dài (${source.length}/${MAX_CHARS} ký tự).`;
      else {
        let parts = draft.mode === 'p'
          ? source.split(/\n\s*\n+/)
            .map(part => part.trim()).filter(Boolean).flatMap(splitLongParagraph)
          : source.replace(/\n+/g, ' ').split(/(?<=[.!?])\s+(?=[\p{Lu}"“])/u)
            .flatMap(part => splitByLength(part, MAX_SEGMENT_CHARS));
        if (parts.length > MAX_SEGMENTS) draft.error = `Quá ${MAX_SEGMENTS} đoạn, hãy rút gọn văn bản.`;
        else {
          if (draft.levelSource === 'estimate') draft.level = estimateArticleLevel(source);
          draft.segments = parts.map(text => ({ source: text, translation: '' }));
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

    captureSourceSelection(event) {
      const selection = this.shadowRoot.getSelection?.()
        || this.ownerDocument.getSelection?.()
        || window.getSelection?.();
      const selectedText = selection?.toString().trim().replace(/\s+/g, ' ');
      const range = selection?.getComposedRanges?.({ shadowRoots: [this.shadowRoot] })?.[0]
        || (selection?.rangeCount ? selection.getRangeAt(0) : null);
      const anchor = range?.startContainer || selection?.anchorNode;
      const anchorElement = anchor?.nodeType === 1 ? anchor : anchor?.parentElement;
      const focus = range?.endContainer || selection?.focusNode;
      const focusElement = focus?.nodeType === 1 ? focus : focus?.parentElement;
      const button = this.shadowRoot.querySelector('#add-source-selection');
      if (!button) return;
      if (event?.target?.closest?.('#add-source-selection')) return;
      if (this.shadowRoot.activeElement === button) return;
      if (!selectedText || !anchorElement?.closest('.original-text') || !focusElement?.closest('.original-text') || selectedText.length > 120) {
        button.hidden = true;
        return;
      }
      button.dataset.selectedText = selectedText;
      button.textContent = `+ Thêm “${selectedText.slice(0, 48)}${selectedText.length > 48 ? '…' : ''}” vào từ vựng`;
      button.hidden = false;
    }

    addSourceSelection(value) {
      const word = String(value || '').trim().replace(/\s+/g, ' ').replace(/^[,.;:!?“"'()]+|[,.;:!?“"'()]+$/g, '');
      if (!word) return;
      const existing = this.vocabularyList().some(item => item.word.toLocaleLowerCase() === word.toLocaleLowerCase());
      if (existing) {
        draft.notice = `“${word}” đã có trong danh sách từ vựng của bài.`;
      } else {
        draft.sourceVocabulary.push({ word, pos: '', pronunciation: '', meaningVi: '', example: '' });
        draft.selectedVocab[word.toLocaleLowerCase()] = true;
        draft.notice = `Đã thêm và chọn “${word}”. Nhấn “Lưu từ đã chọn vào Vocabulary” để lưu.`;
      }
      this.render();
    }

    removeSourceWord(index) {
      if (!Number.isInteger(index) || index < 0 || index >= draft.sourceVocabulary.length) return;
      draft.sourceVocabulary.splice(index, 1);
      this.render();
    }

    async grade(index = draft.currentIndex) {
      draft.error = '';
      const segment = draft.segments[index];
      const translation = segment?.translation.trim();
      if (!segment || !translation) {
        draft.error = `Hãy nhập bản dịch đoạn ${index + 1} trước khi chấm.`;
        this.render();
        return;
      }
      if (segment.source.length > MAX_CHARS || translation.length > MAX_CHARS) {
        draft.error = `Đoạn đang dịch vượt quá ${MAX_CHARS.toLocaleString('vi-VN')} ký tự.`;
        this.render();
        return;
      }

      draft.busy = true;
      draft.notice = '';
      draft.progress = `Đang chấm đoạn ${index + 1}/${draft.segments.length}...`;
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
            direction: draft.direction,
            segments: [{ i: index, source: segment.source, translation }],
          }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Không thể chấm bài.');
        draft.segmentResults[index] = result;
        draft.notice = `Đã chấm đoạn ${index + 1}/${draft.segments.length}. Gợi ý và ghi chú đã cập nhật trên phiếu học.`;
      } catch (error) {
        draft.error = `Không chấm được: ${error.message || 'lỗi mạng'}`;
      } finally {
        draft.busy = false;
        draft.progress = '';
        this.render();
      }
    }

    async extractVocabulary() {
      draft.error = '';
      draft.notice = '';
      const source = draft.source.trim();
      if (!source) {
        draft.error = 'Hãy tải lên hoặc dán bài báo trước khi AI chọn từ mới.';
        this.render();
        return;
      }
      if (source.length > MAX_CHARS) {
        draft.error = `Văn bản vượt quá ${MAX_CHARS.toLocaleString('vi-VN')} ký tự.`;
        this.render();
        return;
      }
      draft.busy = true;
      draft.progress = 'AI đang đọc bài và điền dữ liệu từ vựng...';
      try {
        if (typeof window.getTranslationAccessToken !== 'function') {
          throw new Error('Trang web chưa cấu hình xác thực Supabase cho tính năng này.');
        }
        const accessToken = await window.getTranslationAccessToken();
        if (!accessToken) throw new Error('Hãy đăng nhập trong phần Settings trước khi dùng AI.');
        this.render();
        const response = await fetch(this.getAttribute('data-extract-api-url') || '/api/extract-vocabulary', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({
            direction: draft.direction,
            sourceName: draft.sourceReference.trim() || draft.title.trim(),
            source,
          }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Không thể trích từ mới.');
        if (!Array.isArray(result.vocab)) throw new Error('AI trả về danh sách từ không hợp lệ.');
        draft.extractedVocab = result.vocab;
        if (CEFR_LEVELS.includes(result.level)) {
          draft.level = result.level;
          draft.levelSource = 'ai';
        }
        const topics = window.vocabularyTopicOptions?.() || [];
        const detectedTopic = topics.find(topic => topic.toLocaleLowerCase() === String(result.topic || '').trim().toLocaleLowerCase());
        if (detectedTopic) draft.topic = detectedTopic;
        draft.selectedVocab = {};
        draft.notice = result.vocab.length
          ? `AI đã chọn ${result.vocab.length} từ/cụm từ. Chọn từ muốn lưu vào Vocabulary.`
          : 'AI không tìm được từ/cụm từ phù hợp trong bài.';
      } catch (error) {
        draft.error = `Không chọn được từ mới: ${error.message || 'lỗi mạng'}`;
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
      const segmentSummaries = results.flatMap((result, index) => {
        const summary = String(result.summary || '').trim();
        return summary ? [`Đoạn ${index + 1}: ${summary}`] : [];
      });
      draft.result = {
        scores,
        summary: [`Tổng kết toàn bài gồm ${results.length} đoạn.`, ...segmentSummaries].join('\n'),
        segments: results.flatMap(result => result.segments || []).sort((a, b) => a.i - b.i),
        vocab: this.gradedVocabularyList().slice(0, 40),
        tip: [...new Set(results.map(result => result.tip).filter(Boolean))].slice(0, 5).join(' '),
      };
      draft.stage = 'results';
      draft.error = '';
      this.render();
    }

    addVocab(button) {
      const source = button.dataset.vocabScope === 'summary'
        ? draft.result?.vocab
        : button.dataset.vocabScope === 'extracted'
          ? draft.extractedVocab
          : button.dataset.vocabScope === 'source'
            ? draft.sourceVocabulary
            : button.dataset.vocabScope === 'graded'
              ? this.gradedVocabularyList()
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
        const result = window.addTranslationVocabularyWord({
          ...word,
          source: draft.sourceReference.trim() || draft.title.trim() || 'Translation practice',
        });
        draft.addedVocab[key] = result.status;
        draft.notice = result.message;
        draft.error = '';
      } catch (error) {
        draft.error = error.message || 'Không thêm được từ vào Vocabulary.';
      }
      this.render();
    }

    addSelectedVocab(scope) {
      draft.error = '';
      draft.notice = '';
      if (typeof window.addTranslationVocabularyWord !== 'function') {
        draft.error = 'Trang web chưa kết nối chức năng Vocabulary.';
        this.render();
        return;
      }
      const words = scope === 'summary'
        ? draft.result?.vocab || []
        : scope === 'extracted'
          ? draft.extractedVocab || []
          : scope === 'source'
            ? draft.sourceVocabulary || []
            : scope === 'graded'
              ? this.gradedVocabularyList()
              : draft.segmentResults[draft.currentIndex]?.vocab || [];
      const selected = [...new Map(words
        .filter(word => draft.selectedVocab[String(word.word || '').trim().toLowerCase()])
        .map(word => [String(word.word || '').trim().toLowerCase(), word])).values()];
      if (!selected.length) {
        draft.error = 'Hãy chọn ít nhất một từ mới.';
        this.render();
        return;
      }
      let added = 0;
      let existing = 0;
      for (const word of selected) {
        const key = String(word.word || '').trim().toLowerCase();
        try {
          const result = window.addTranslationVocabularyWord({
            ...word,
            source: draft.sourceReference.trim() || draft.title.trim() || 'Translation practice',
          });
          draft.addedVocab[key] = result.status;
          delete draft.selectedVocab[key];
          if (result.status === 'added') added += 1;
          else existing += 1;
        } catch (error) {
          draft.error = `Không thêm được “${word.word}”: ${error.message || 'lỗi không xác định'}`;
          break;
        }
      }
      if (!draft.error) {
        draft.notice = `Đã thêm ${added} từ mới vào Vocabulary${existing ? `; ${existing} từ đã có sẵn` : ''}.`;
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

    saveArticle() {
      if (!draft.source.trim()) {
        draft.error = 'Hãy nhập hoặc tải văn bản nguồn trước khi lưu.';
        this.render();
        return;
      }
      if (typeof window.saveTranslationArticle !== 'function') {
        draft.error = 'Trang web chưa kết nối kho bài dịch.';
        this.render();
        return;
      }
      const article = {
        id: draft.articleId || (crypto.randomUUID?.() || `translation-${Date.now()}-${Math.random().toString(36).slice(2)}`),
        title: draft.title.trim() || 'Bài dịch chưa đặt tên',
        sourceReference: draft.sourceReference.trim(),
        translationDate: draft.translationDate,
        topic: draft.topic.trim(),
        level: draft.level,
        levelSource: draft.levelSource,
        sourceVocabulary: draft.sourceVocabulary,
        direction: draft.direction,
        source: draft.source,
        segments: draft.segments,
        segmentResults: draft.segmentResults,
        extractedVocab: draft.extractedVocab,
        result: draft.result,
        createdAt: draft.articleId
          ? window.getTranslationArticles?.().find(item => item.id === draft.articleId)?.createdAt || new Date().toISOString()
          : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      try {
        window.saveTranslationArticle(article);
        draft.articleId = article.id;
        draft.notice = 'Đã lưu bài vào kho bài dịch.';
        draft.error = '';
      } catch (error) {
        draft.error = error.message || 'Không lưu được bài dịch.';
      }
      this.render();
    }

    openArticle(id) {
      const article = window.getTranslationArticles?.().find(item => item.id === id);
      if (!article) {
        draft.error = 'Không tìm thấy bài dịch đã lưu.';
        this.render();
        return;
      }
      Object.assign(draft, {
        source: article.source || '',
        title: article.title || '',
        sourceReference: article.sourceReference || '',
        translationDate: /^\d{4}-\d{2}-\d{2}$/.test(article.translationDate || '')
          ? article.translationDate
          : (article.updatedAt || article.createdAt || localDate()).slice(0, 10),
        topic: article.topic || 'Education & Learning',
        level: article.level || 'B1',
        levelSource: ['ai', 'manual'].includes(article.levelSource) ? article.levelSource : 'estimate',
        sourceVocabulary: Array.isArray(article.sourceVocabulary) ? article.sourceVocabulary : [],
        articleId: article.id,
        direction: article.direction === 'vi-en' ? 'vi-en' : 'en-vi',
        segments: Array.isArray(article.segments) ? article.segments : [],
        segmentResults: Array.isArray(article.segmentResults) ? article.segmentResults : [],
        extractedVocab: Array.isArray(article.extractedVocab) ? article.extractedVocab : null,
        currentIndex: 0,
        result: article.result || null,
        selectedVocab: {},
        addedVocab: {},
        stage: article.result ? 'results' : article.segments?.length ? 'translate' : 'source',
        error: '',
        notice: '',
      });
      this.render();
    }

    deleteArticle(id) {
      if (typeof window.deleteTranslationArticle !== 'function') {
        draft.error = 'Trang web chưa kết nối kho bài dịch.';
        this.render();
        return;
      }
      if (!confirm('Xóa bài dịch đã lưu này?')) return;
      window.deleteTranslationArticle(id);
      if (draft.articleId === id) draft.articleId = '';
      draft.notice = 'Đã xóa bài dịch.';
      this.render();
    }

    savedArticlesMarkup() {
      if (typeof window.getTranslationArticles !== 'function') return '';
      const articles = window.getTranslationArticles();
      const rows = articles.map(article => {
        const date = article.translationDate ? displayDate(article.translationDate) : article.updatedAt ? new Date(article.updatedAt).toLocaleDateString('vi-VN') : '';
        const progress = `${(article.segmentResults || []).filter(Boolean).length}/${(article.segments || []).length} đoạn`;
        const actions = `<div class="archive-actions"><button class="secondary" data-action="open-article" data-article-id="${escapeHtml(article.id)}">Mở</button><button class="secondary" data-action="delete-article" data-article-id="${escapeHtml(article.id)}">Xóa</button></div>`;
        return { article, date, progress, actions };
      });
      const content = draft.archiveView === 'gallery'
        ? `<div class="archive-gallery">${rows.map(({ article, date, progress, actions }) => `<article class="archive-card"><h3>${escapeHtml(article.title || 'Bài dịch chưa đặt tên')}</h3><div class="muted">${escapeHtml(article.sourceReference || 'Chưa ghi nguồn')} · ${escapeHtml(date)}</div><p><span class="tag">${escapeHtml(article.topic || 'Chưa chọn chủ đề')}</span><span class="tag">${escapeHtml(article.level || 'B1')}</span></p><div class="muted">${article.direction === 'vi-en' ? 'Việt → Anh' : 'Anh → Việt'} · ${(article.segments || []).length} đoạn · ${progress}</div>${actions}</article>`).join('') || '<p class="muted">Chưa lưu bài dịch nào.</p>'}</div>`
        : `<div class="table-wrap"><table class="archive-table"><thead><tr><th>Tên bài</th><th>Nguồn</th><th>Ngày học</th><th>Chủ đề</th><th>Trình độ</th><th>Chiều dịch</th><th>Tiến độ</th><th></th></tr></thead><tbody>${rows.map(({ article, date, progress, actions }) => `<tr><td><strong>${escapeHtml(article.title || 'Bài dịch chưa đặt tên')}</strong></td><td>${escapeHtml(article.sourceReference || '—')}</td><td>${escapeHtml(date)}</td><td>${escapeHtml(article.topic || '—')}</td><td>${escapeHtml(article.level || 'B1')}</td><td>${article.direction === 'vi-en' ? 'Việt → Anh' : 'Anh → Việt'}</td><td>${progress}</td><td>${actions}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">Chưa lưu bài dịch nào.</td></tr>'}</tbody></table></div>`;
      return `<section class="card"><div class="archive-heading"><h2>Kho bài dịch</h2><div class="row"><button class="secondary ${draft.archiveView === 'table' ? 'active' : ''}" data-action="archive-view" data-view="table">Trang tính</button><button class="secondary ${draft.archiveView === 'gallery' ? 'active' : ''}" data-action="archive-view" data-view="gallery">Gallery</button></div></div>${content}</section>`;
    }

    exportWord() {
      const reviewed = new Map((draft.result?.segments || []).map(segment => [segment.i, segment.revised]));
      const rows = draft.segments.map((segment, index) => {
        const aiSuggestion = reviewed.get(index) || '';
        return `<tr><td>${escapeHtml(segment.source)}</td><td>${escapeHtml(segment.translation)}</td><td>${escapeHtml(aiSuggestion)}</td></tr>`;
      }).join('');
      const headers = draft.direction === 'en-vi'
        ? ['English', 'Bản dịch của bạn (Tiếng Việt)', 'Bản AI gợi ý (Tiếng Việt)']
        : ['Tiếng Việt (bản gốc)', 'English · bản dịch của bạn', 'English · bản AI gợi ý'];
      const title = escapeHtml(draft.title.trim() || 'Bản dịch');
      const metadata = [
        `Ngày dịch: ${displayDate(draft.translationDate)}`,
        draft.sourceReference.trim() ? `SOURCE: ${escapeHtml(draft.sourceReference)}` : '',
      ].filter(Boolean).join(' · ');
      const reference = `<p class="source">${metadata}</p>`;
      const html = `<!doctype html><html lang="vi" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>
        @page{size:landscape;margin:1.5cm}body{font:11pt/1.5 Calibri,Arial,sans-serif;max-width:1200px;margin:24px auto;padding:0 18px;color:#20242a}h1{font-size:18pt}.source{color:#606773}table{width:100%;border-collapse:collapse;table-layout:fixed;mso-table-lspace:0pt;mso-table-rspace:0pt}th,td{width:33.333%;border:1px solid #9aa0a8;padding:10px;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere}th{background:#f1edff;text-align:left}tr:nth-child(even){background:#fafafa}
        </style></head><body><h1>${title}</h1>${reference}<table><thead><tr>${headers.map(header => `<th>${header}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></body></html>`;
      const blob = new Blob([html], { type: 'application/msword;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const filename = (draft.title.trim() || 'ban-dich').replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '') || 'ban-dich';
      link.download = `${filename}.doc`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    gradedVocabularyList() {
      const byWord = new Map();
      draft.segmentResults.flatMap(result => result?.vocab || []).forEach(word => {
        const term = String(word?.word || '').trim();
        if (!term) return;
        const key = term.toLocaleLowerCase();
        const prior = byWord.get(key);
        byWord.set(key, prior
          ? { ...word, ...Object.fromEntries(Object.entries(prior).filter(([, value]) => value)) }
          : { ...word, word: term });
      });
      return [...byWord.values()];
    }

    vocabularyList() {
      const extracted = (draft.extractedVocab || []).map(word => ({ ...word, word: String(word.word || '').trim() })).filter(word => word.word);
      const byWord = new Map();
      [...draft.sourceVocabulary, ...extracted, ...this.gradedVocabularyList()].forEach(word => {
        const key = word.word.toLocaleLowerCase();
        const prior = byWord.get(key);
        byWord.set(key, prior ? { ...word, ...Object.fromEntries(Object.entries(prior).filter(([, value]) => value)) } : word);
      });
      return [...byWord.values()];
    }

    selectedSourceVocabularyMarkup() {
      if (!draft.sourceVocabulary.length) return '';
      return `<section class="source-vocabulary"><h2>Từ bạn chọn thêm từ bài gốc</h2><p class="muted">Tick từ/cụm muốn lưu vào Vocabulary; danh sách này tách riêng với gợi ý của AI.</p>${this.vocabMarkup(draft.sourceVocabulary, 'source')}</section>`;
    }

    highlightedSource(text) {
      const words = this.vocabularyList().map((word, index) => ({ word, index }))
        .sort((a, b) => b.word.word.length - a.word.word.length);
      if (!words.length) return escapeHtml(text);
      const pattern = new RegExp(`(^|[^\\p{L}\\p{N}_])(${words.map(item => item.word.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?=$|[^\\p{L}\\p{N}_])`, 'giu');
      let html = '';
      let cursor = 0;
      for (const match of text.matchAll(pattern)) {
        const start = match.index + match[1].length;
        const end = start + match[2].length;
        html += escapeHtml(text.slice(cursor, start));
        const item = words.find(candidate => candidate.word.word.toLocaleLowerCase() === match[2].toLocaleLowerCase());
        if (!item) continue;
        const word = item.word;
        const details = [
          word.pos ? `<span class="tip-pos">${escapeHtml(word.pos)}</span>` : '',
          word.pronunciation ? `<span class="tip-ipa">${escapeHtml(word.pronunciation)}</span>` : '',
          word.meaningVi ? `<span class="tip-meaning">${escapeHtml(word.meaningVi)}</span>` : '',
          word.example ? `<span class="tip-example">${escapeHtml(word.example)}</span>` : '',
        ].filter(Boolean).join('');
        html += `<span class="vocab-tip"><button type="button" class="vocab-mark" data-vocab-index="${item.index}" aria-expanded="false">${escapeHtml(text.slice(start, end))}</button><span class="vocab-popover">${details || '<span class="muted">Chưa có giải nghĩa.</span>'}</span></span>`;
        cursor = end;
      }
      return html + escapeHtml(text.slice(cursor));
    }

    segmentReview(index) {
      const feedback = draft.segmentResults[index];
      return feedback?.segments?.find(item => Number(item.i) === index) || null;
    }

    studySheetMarkup() {
      const words = this.vocabularyList();
      const gradedVocab = this.gradedVocabularyList();
      const complete = draft.segments.length > 0 && draft.segmentResults.every(Boolean);
      const sourceLanguage = draft.direction === 'en-vi' ? 'English' : 'Tiếng Việt';
      const targetLanguage = draft.direction === 'en-vi' ? 'Tiếng Việt' : 'English';
      const rows = draft.segments.map((segment, index) => {
        const feedback = this.segmentReview(index);
        const gradeResult = draft.segmentResults[index];
        const notes = feedback?.issues?.length
          ? feedback.issues.map(issue => `<li>${issue.type ? `<strong>${escapeHtml(issue.type)}:</strong> ` : ''}${escapeHtml(issue.why || issue.fix || '')}${issue.fix && issue.why ? ` <span class="note-fix">Gợi ý: ${escapeHtml(issue.fix)}</span>` : ''}</li>`).join('')
          : gradeResult?.summary ? `<li>${escapeHtml(gradeResult.summary)}</li>` : '<li class="muted">Chấm đoạn này để xem ghi chú về cấu trúc và cách kết hợp từ.</li>';
        return `<article class="sheet-row"><section class="paper-panel original-panel"><div class="panel-label">${sourceLanguage} · Đoạn ${index + 1}</div><div class="original-text">${this.highlightedSource(segment.source)}</div></section>
          <section class="paper-panel practice-panel"><div class="panel-label">${targetLanguage} · Luyện dịch</div>
            <label class="field-label" for="translation-${index}">Bản dịch nháp của tôi</label>
            <textarea id="translation-${index}" data-translation="${index}" aria-label="Bản dịch nháp đoạn ${index + 1}" placeholder="Viết hoặc dán bản dịch ${targetLanguage} tại đây" ${draft.busy ? 'disabled' : ''}>${escapeHtml(segment.translation)}</textarea>
            <div class="practice-lower"><div class="answer-box suggestion-box"><div class="field-label">Bản dịch gợi ý</div><div class="answer-copy ${draft.showSuggestions ? '' : 'concealed'}">${escapeHtml(feedback?.revised || 'Gợi ý sẽ xuất hiện sau khi chấm đoạn này.')}</div></div>
              <div class="answer-box notes-box"><div class="field-label">Ghi chú cấu trúc ngữ pháp / collocation</div><ul>${notes}</ul></div></div>
            <div class="row"><button data-action="grade" data-segment-index="${index}" ${draft.busy ? 'disabled' : ''}>${draft.busy && draft.currentIndex === index ? 'Đang chấm...' : gradeResult ? 'Chấm lại đoạn này' : 'Chấm đoạn này'}</button>
              <span class="grade-status">${gradeResult ? 'Đã có góp ý' : 'Chưa chấm'}</span></div>
          </section></article>`;
      }).join('');
      return `<header class="sheet-header">
          <div class="sheet-kicker">ONE-PAGE TRANSLATION &amp; VOCAB MASTER SHEET</div>
          <h1>${escapeHtml(draft.title.trim() || 'Bài luyện dịch')}</h1>
          <div class="sheet-meta"><span><strong>Nguồn</strong> ${escapeHtml(draft.sourceReference || 'Chưa ghi nguồn')}</span><span><strong>Ngày học</strong> ${escapeHtml(displayDate(draft.translationDate))}</span></div>
          <div class="sheet-stats"><div><strong>${words.length}</strong><span>từ / cụm từ mới</span></div><div><strong>${escapeHtml(draft.level || '—')}</strong><span>trình độ</span></div><div><strong>${escapeHtml(draft.topic || 'Chưa chọn')}</strong><span>chủ đề</span></div></div>
        </header>
        <nav class="study-toolbar" aria-label="Công cụ phiếu học">
          <button class="secondary" data-action="toggle-meanings">${draft.showMeanings ? 'Ẩn' : 'Hiện'} nghĩa từ mới</button>
          <button class="secondary" data-action="toggle-suggestions">${draft.showSuggestions ? 'Ẩn' : 'Hiện'} bản dịch gợi ý</button>
          <button class="secondary" data-action="print">Xuất ra bản in / Lưu PDF</button>
          <button class="secondary" data-action="save-article">Lưu bài</button>
          ${complete ? '<button data-action="finish">Xem tổng kết</button>' : ''}
          <button class="secondary" data-action="back">Sửa bài / từ vựng</button>
          <button class="secondary" id="add-source-selection" data-action="add-source-selection" hidden>+ Thêm phần đang bôi chọn vào từ vựng</button>
        </nav>
        <div class="sheet-columns"><div class="column-heading">${sourceLanguage} · Văn bản gốc</div><div class="column-heading">${targetLanguage} · Luyện dịch &amp; hiệu đính</div></div>
        <p class="selection-hint">Bôi đen từ/cụm từ ở cột bài gốc; nút “+ Thêm” sẽ hiện trên thanh công cụ. Từ đã thêm sẽ được chọn sẵn, nhấn nút lưu bên dưới để đưa vào Vocabulary.</p>
        <div class="sheet-body">${rows || '<p class="muted">Chưa có đoạn văn bản. Hãy quay lại để nhập bài.</p>'}</div>
        ${this.selectedSourceVocabularyMarkup()}
        ${gradedVocab.length ? `<section class="source-vocabulary"><h2>Từ mới AI gợi ý sau khi chấm (${gradedVocab.length})</h2><p class="muted">Từ vựng được gom từ các đoạn đã chấm. Tick từ muốn thêm vào Vocabulary.</p>${this.vocabMarkup(gradedVocab, 'graded')}</section>` : ''}
        ${words.length ? `<details class="vocab-reference"><summary>Danh sách từ vựng (${words.length})</summary><div class="vocab-reference-list">${words.map(word => `<span><strong>${escapeHtml(word.word)}</strong>${word.pronunciation ? ` <em>${escapeHtml(word.pronunciation)}</em>` : ''}${word.meaningVi ? ` — <span class="vocab-meaning">${escapeHtml(word.meaningVi)}</span>` : ''}</span>`).join('')}</div></details>` : ''}
        ${draft.progress ? `<p class="muted" role="status">${escapeHtml(draft.progress)}</p>` : ''}`;
    }

    render() {
      const styles = `
        :host{--tx:var(--text,#304B8E);--mu:var(--text-muted,#4688BD);--bg:var(--surface,#FFFEF8);--soft:var(--primary-soft,#E1F4F5);--bd:var(--border,#D9DDCC);--ac:var(--primary,#304B8E);--acbg:var(--primary-soft,#E1F4F5);--ok:var(--green,#4688BD);--bad:var(--danger,#C94C59);--wa:var(--orange,#4688BD);display:block;color:var(--tx);font:15px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
        :host-context([data-theme="dark"]){--tx:var(--text,#F0EFE0);--mu:var(--text-muted,#83D7EA);--bg:var(--surface,#202D49);--soft:var(--primary-soft,#304B8E);--bd:var(--border,#3B5275);--ac:var(--primary,#83D7EA);--acbg:var(--primary-soft,#304B8E);--ok:var(--green,#83D7EA);--bad:var(--danger,#F87171);--wa:var(--orange,#83D7EA)}
        *{box-sizing:border-box}.card{background:var(--bg);border:1px solid var(--bd);border-radius:14px;padding:16px;margin-bottom:12px}
        h2{font-size:1.2rem;margin:0 0 4px}h3{font-size:1rem;margin:16px 0 8px}.muted{color:var(--mu);font-size:.88rem}
        textarea,select,input[type=file],input[type=text],input[type=date]{width:100%;font:inherit;color:var(--tx);background:var(--soft);border:1px solid var(--bd);border-radius:10px;padding:9px}
        textarea{min-height:110px;resize:vertical}.source-input{min-height:300px}.source-input.expanded{min-height:65vh}.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:10px}
        button{font:inherit;font-weight:650;border:0;border-radius:10px;padding:9px 16px;cursor:pointer;background:var(--ac);color:#fff}
        button.secondary{background:transparent;color:var(--ac);border:1px solid var(--ac)}button:disabled{opacity:.55;cursor:wait}
        .grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;margin-bottom:12px}.meta-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:12px}.source{background:var(--acbg);border-left:4px solid var(--ac);padding:10px 12px;border-radius:8px;white-space:pre-wrap}.revision{border-left:3px solid var(--ok);background:var(--soft);padding:9px 12px;margin-top:8px;border-radius:8px;white-space:pre-wrap}.translation-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.translation-cell{min-width:0;padding:10px;border:1px solid var(--bd);border-radius:8px;white-space:pre-wrap;overflow-wrap:anywhere}.source-text,.translation-text{margin-top:5px}.translation-legend{margin-top:8px}.translation-correct{color:var(--ok);background:color-mix(in srgb,var(--ok) 13%,transparent);border-radius:3px}.translation-incorrect{color:var(--bad);text-decoration:underline;text-decoration-color:var(--bad);text-decoration-thickness:2px;text-underline-offset:2px}.issue-list{margin-top:10px}
        .score{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:4px 18px}.bar{height:8px;background:var(--bd);border-radius:6px;overflow:hidden;margin:3px 0 10px}.bar i{display:block;height:100%;background:var(--ac)}
        .big{font-size:2.4rem;font-weight:800;color:var(--ac);line-height:1}.result-head{display:flex;gap:20px;align-items:center;flex-wrap:wrap}.result-summary{white-space:pre-line}
        .item{border:1px solid var(--bd);border-radius:10px;padding:10px 12px;margin-top:8px}.major{color:var(--bad);font-weight:700}.minor{color:var(--wa);font-weight:700}.ok{color:var(--ok);font-weight:700}
        .tag{display:inline-block;font-size:.72rem;color:var(--mu);border:1px solid var(--bd);border-radius:99px;padding:0 9px;margin-right:6px}
        .quote{text-decoration:line-through}.fix{color:var(--ok);font-weight:600}.error{color:var(--bad);margin-top:8px}.table-wrap{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:.9rem}
        th,td{border-bottom:1px solid var(--bd);padding:7px 8px;text-align:left;vertical-align:top}a{color:var(--ac)}
        .sheet-header{padding:24px clamp(16px,4vw,48px);background:#faf8f2;border:1px solid #e9e2d5;border-radius:16px;margin-bottom:12px;color:#292821}.sheet-kicker{font:700 .72rem/1.4 system-ui,sans-serif;letter-spacing:.13em;color:#82785f}.sheet-header h1{font:600 clamp(1.7rem,3vw,2.4rem)/1.15 Georgia,"Times New Roman",serif;margin:8px 0}.sheet-meta{display:flex;gap:24px;flex-wrap:wrap;font: .9rem/1.5 system-ui,sans-serif;color:#676354}.sheet-meta strong{color:#302e27;margin-right:5px}.sheet-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:18px}.sheet-stats div{display:flex;align-items:baseline;gap:8px;padding:10px 12px;border-top:1px solid #dcd5c7;font: .84rem/1.4 system-ui,sans-serif}.sheet-stats strong{font-size:1.05rem;color:#615838}.study-toolbar{position:sticky;top:8px;z-index:5;display:flex;gap:8px;flex-wrap:wrap;padding:9px;background:color-mix(in srgb,var(--bg) 94%,transparent);border:1px solid var(--bd);border-radius:12px;backdrop-filter:blur(8px);margin-bottom:12px}.sheet-columns{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;margin:12px 0 7px}.column-heading,.panel-label,.field-label{font:700 .78rem/1.4 system-ui,sans-serif;letter-spacing:.02em;color:var(--mu)}.column-heading{padding:0 4px}.sheet-body{display:grid;gap:12px}.sheet-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:stretch;gap:12px}.paper-panel{min-width:0;border:1px solid var(--bd);border-radius:12px;background:var(--bg);padding:16px}.original-panel{background:#fffdf8}.panel-label{margin-bottom:10px}.original-text{font:1.07rem/1.85 Georgia,"Times New Roman",serif;white-space:pre-wrap;overflow-wrap:anywhere;color:#28271f}.practice-panel textarea{min-height:120px;font:1rem/1.65 Georgia,"Times New Roman",serif;background:var(--soft)}.field-label{display:block;margin:7px 0 5px}.practice-lower{display:grid;gap:8px;margin-top:9px}.answer-box{border:1px solid var(--bd);border-radius:9px;padding:10px 12px;background:var(--soft)}.answer-copy{font:1rem/1.65 Georgia,"Times New Roman",serif;white-space:pre-wrap;overflow-wrap:anywhere;margin-top:5px}.concealed{filter:blur(7px);user-select:none}.notes-box ul{margin:5px 0 0;padding-left:19px;font: .9rem/1.6 system-ui,sans-serif}.notes-box li+li{margin-top:5px}.note-fix{color:var(--ok)}.grade-status{font: .8rem system-ui,sans-serif;color:var(--mu)}.vocab-tip{position:relative;display:inline}.vocab-mark{display:inline;background:#fff0a8;color:#403714;border:0;border-radius:3px;padding:0 2px;font:inherit;cursor:pointer}.vocab-mark:hover,.vocab-mark:focus-visible{background:#ffe27a;outline:2px solid #bf9a28;outline-offset:1px}.vocab-popover{display:none;position:absolute;z-index:8;left:0;bottom:calc(100% + 6px);width:max-content;max-width:min(300px,80vw);padding:9px 11px;background:#28271f;color:#fff;border-radius:8px;box-shadow:0 5px 18px #0003;font: .82rem/1.5 system-ui,sans-serif;white-space:normal}.vocab-tip.open .vocab-popover,.vocab-tip:hover .vocab-popover,.vocab-tip:focus-within .vocab-popover{display:grid;gap:3px}        .tip-pos{font-weight:700;color:#e8d993}.tip-ipa{font-style:italic;color:#d9d4c3}.tip-meaning,.vocab-meaning{display:${draft.showMeanings ? 'inline' : 'none'}}.tip-example{border-top:1px solid #ffffff44;padding-top:4px;font-family:Georgia,"Times New Roman",serif}.vocab-reference{margin:12px 0;padding:12px 15px;border:1px solid var(--bd);border-radius:10px;background:var(--soft)}.vocab-reference summary{cursor:pointer;font-weight:650}.vocab-reference-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:7px;margin-top:10px;font: .88rem/1.5 system-ui,sans-serif}.vocab-reference-list em{color:var(--mu)}
        :host{font-family:inherit}.sheet-header{background:var(--bg);border-color:var(--bd);color:var(--tx)}.sheet-header h1{font-family:inherit}.sheet-kicker,.sheet-meta,.sheet-meta strong,.sheet-stats div,.column-heading,.panel-label,.field-label,.notes-box ul,.grade-status,.vocab-reference-list{font-family:inherit}.sheet-kicker,.sheet-meta,.sheet-meta strong,.sheet-stats div,.sheet-stats strong{color:var(--tx)}.sheet-stats strong,.sheet-kicker{color:var(--ac)}.original-panel{background:var(--soft)}.original-text,.practice-panel textarea,.answer-copy,.tip-example{font-family:inherit;color:var(--tx)}.study-toolbar{background:var(--bg)}.vocab-mark{background:var(--blue-soft);color:var(--primary)}.vocab-mark:hover,.vocab-mark:focus-visible{background:var(--blue)}.vocab-popover{background:var(--primary);color:var(--bg)}.tip-pos,.tip-ipa{color:var(--blue)}.topic-picker{display:grid;grid-template-columns:minmax(0,1fr) 40px 40px;gap:6px;align-items:center}.topic-picker button{padding:7px}.level-picker{display:grid;gap:5px;color:var(--mu);font-size:.8rem}.archive-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.archive-heading h2{margin:0}.archive-heading .row{margin:0}.archive-actions{display:flex;gap:5px}.archive-actions button{padding:5px 9px}.archive-table{min-width:880px}.archive-gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}.archive-card{padding:13px;border:1px solid var(--bd);border-radius:11px;background:var(--soft)}.archive-card h3{margin:0 0 6px}.archive-card p{margin:8px 0}.source-vocabulary{margin-top:16px;padding:14px;border:1px solid var(--bd);border-radius:12px;background:var(--soft)}.source-vocabulary h2{margin:0}.source-vocabulary .table-wrap{margin-top:8px}.topic-picker .topic-remove{color:var(--bad);border-color:var(--bad)}.secondary.active{background:var(--ac);color:var(--bg)}.selection-hint{margin:0 0 8px;color:var(--mu);font-size:.85rem}#add-source-selection:not([hidden]){display:inline-flex}
        @media(max-width:760px){.sheet-row,.sheet-columns{grid-template-columns:1fr}.sheet-columns{display:none}.sheet-stats{grid-template-columns:1fr}.study-toolbar{top:0}.archive-heading{align-items:flex-start}.topic-picker{grid-template-columns:minmax(0,1fr) 36px 36px}}
        @media print{:host{color:#222;background:#fff;font-size:10pt}.sheet-header{background:#faf8f2!important;print-color-adjust:exact;-webkit-print-color-adjust:exact}.study-toolbar,.error,.row button,.vocab-reference{display:none!important}.sheet-row{break-inside:avoid;grid-template-columns:1fr 1fr}.sheet-body{gap:6px}.paper-panel{padding:10px;border-color:#aaa}.practice-panel textarea{min-height:90px;border:0;padding:0;background:#fff}.sheet-header,.paper-panel{box-shadow:none}.vocab-mark{background:#fff0a8!important;print-color-adjust:exact;-webkit-print-color-adjust:exact}.vocab-popover{display:none!important}}
        @media(max-width:640px){.grid,.meta-grid,.translation-row{grid-template-columns:1fr}}
      `;
      const error = draft.error ? `<p class="error" role="alert">${escapeHtml(draft.error)}</p>` : '';
      const notice = draft.notice ? `<p class="muted" role="status">${escapeHtml(draft.notice)}</p>` : '';
      this.shadowRoot.innerHTML = `<style>${styles}</style>${this.content()}${error}${notice}`;
    }

    content() {
      if (draft.result) return this.resultMarkup();
      if (draft.stage === 'translate') {
        return this.studySheetMarkup();
      }
      const availableTopics = window.vocabularyTopicOptions?.() || ['Education & Learning'];
      const topicOptions = draft.topic && !availableTopics.includes(draft.topic) ? [...availableTopics, draft.topic] : availableTopics;
      return `<section class="card"><h2>1. Tạo bài tập dịch</h2><p class="muted">Hỗ trợ .txt, .md, .docx hoặc dán trực tiếp. Tối đa ${MAX_CHARS.toLocaleString('vi-VN')} ký tự và ${MAX_SEGMENTS} đoạn sau khi tự tách.</p>
        <div class="grid"><select id="direction" aria-label="Chiều dịch"><option value="en-vi" ${draft.direction === 'en-vi' ? 'selected' : ''}>Anh → Việt</option><option value="vi-en" ${draft.direction === 'vi-en' ? 'selected' : ''}>Việt → Anh</option></select></div>
        <div class="meta-grid"><input id="articleTitle" type="text" maxlength="160" aria-label="Tên bài" placeholder="Tên bài / tiêu đề" value="${escapeHtml(draft.title)}">
        <input id="sourceReference" type="text" maxlength="500" aria-label="SOURCE" placeholder="SOURCE - tên bài báo / nguồn để lưu sau này" value="${escapeHtml(draft.sourceReference)}">
        <input id="translationDate" type="date" aria-label="Ngày dịch" value="${escapeHtml(draft.translationDate)}">
        <div class="topic-picker"><select id="articleTopic" aria-label="Chủ đề bài viết">${topicOptions.map(topic => `<option value="${escapeHtml(topic)}" ${draft.topic === topic ? 'selected' : ''}>${escapeHtml(topic)}</option>`).join('')}</select><button class="secondary topic-add" type="button" data-action="add-topic" aria-label="Thêm chủ đề">+</button><button class="secondary topic-remove" type="button" data-action="remove-topic" aria-label="Xóa chủ đề">−</button></div>
        <label class="level-picker"><span>Trình độ ước tính tự động</span><select id="articleLevel" aria-label="Trình độ bài viết">${CEFR_LEVELS.map(level => `<option value="${level}" ${draft.level === level ? 'selected' : ''}>${level}</option>`).join('')}</select></label></div>
        <input id="sourceFile" type="file" accept=".txt,.md,.docx">
        <textarea id="source" class="source-input ${draft.sourceExpanded ? 'expanded' : ''}" placeholder="...hoặc dán văn bản nguồn vào đây">${escapeHtml(draft.source)}</textarea>
        <div class="row"><select id="splitMode" aria-label="Cách tách văn bản"><option value="p" ${draft.mode === 'p' ? 'selected' : ''}>Tách theo đoạn</option><option value="s" ${draft.mode === 's' ? 'selected' : ''}>Tách theo câu</option></select>
        <button class="secondary" data-action="toggle-source-size">${draft.sourceExpanded ? 'Thu gọn ô nhập' : 'Mở rộng ô nhập'}</button><button data-action="split">Tách đoạn và bắt đầu dịch</button>
        <button class="secondary" data-action="extract-vocabulary" ${draft.busy ? 'disabled' : ''}>${draft.busy ? 'AI đang xử lý...' : 'AI chọn từ mới trong bài & ước tính CEFR'}</button>
        <button class="secondary" data-action="save-article">Lưu nguồn vào kho</button>
        ${draft.segments.length ? '<button class="secondary" data-action="resume">Quay lại bản dịch đang làm</button>' : ''}</div></section>${this.extractedVocabMarkup()}${this.savedArticlesMarkup()}`;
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
        const translation = this.highlightTranslation(source.translation, item.issues || []);
        const issues = (item.issues || []).map(issue => {
          const severity = ['major', 'minor', 'ok'].includes(issue.severity) ? issue.severity : 'minor';
          const severityLabel = { major: 'Lỗi nặng', minor: 'Lỗi nhẹ', ok: 'Tốt' }[severity];
          return `<div style="margin-top:7px"><span class="${severity}">${severityLabel}</span> <span class="tag">${escapeHtml(issue.type)}</span>
            ${issue.fix && severity !== 'ok' ? `<div><strong>Suggested correction:</strong> <span class="fix">${escapeHtml(issue.fix)}</span></div>` : ''}
            ${issue.why ? `<div>${escapeHtml(issue.why)}</div>` : ''}</div>`;
        }).join('');
        return `<div class="item"><div class="translation-row"><div class="translation-cell"><strong>Original</strong><div class="source-text">${escapeHtml(source.source)}</div></div>
          <div class="translation-cell"><strong>Your translation</strong><div class="translation-text">${translation}</div></div>
          <div class="translation-cell"><strong>Suggested translation</strong><div class="revision">${escapeHtml(item.revised || '')}</div></div></div>
          <div class="muted translation-legend"><span class="translation-correct">Green: accurate</span> · <span class="translation-incorrect">Red underline: revise</span></div>
          ${issues ? `<div class="issue-list">${issues}</div>` : ''}</div>`;
      }).join('');
    }

    highlightTranslation(text, issues) {
      const source = String(text || '');
      const candidates = [];
      for (const issue of issues) {
        const quote = String(issue.quote || '').trim();
        if (!quote) continue;
        const start = source.toLocaleLowerCase().indexOf(quote.toLocaleLowerCase());
        if (start < 0) continue;
        candidates.push({
          start,
          end: start + quote.length,
          className: issue.severity === 'ok' ? 'translation-correct' : 'translation-incorrect',
        });
      }
      candidates.sort((a, b) => a.start - b.start || b.end - a.end);
      let cursor = 0;
      let html = '';
      for (const match of candidates) {
        if (match.start < cursor) continue;
        html += escapeHtml(source.slice(cursor, match.start));
        html += `<span class="${match.className}">${escapeHtml(source.slice(match.start, match.end))}</span>`;
        cursor = match.end;
      }
      return html + escapeHtml(source.slice(cursor));
    }

    vocabMarkup(words, scope) {
      const selectedCount = new Set(words
        .filter(word => draft.selectedVocab[String(word.word || '').trim().toLowerCase()])
        .map(word => String(word.word || '').trim().toLowerCase())).size;
      const rows = words.map((word, index) => {
        const verdict = ['ok', 'improve', 'wrong'].includes(word.verdict) ? word.verdict : 'improve';
        const label = { ok: 'Đúng', improve: 'Nên chỉnh', wrong: 'Sai nghĩa' }[verdict];
        const key = String(word.word || '').trim().toLowerCase();
        const addedStatus = draft.addedVocab[key];
        const slug = encodeURIComponent(String(word.word || '').toLowerCase().trim().replace(/\s+/g, '-'));
        const addButton = typeof window.addTranslationVocabularyWord === 'function'
          ? `<button class="secondary" data-action="add-vocab" data-vocab-scope="${scope}" data-vocab-index="${index}" ${addedStatus ? 'disabled' : ''}>${addedStatus === 'added' ? 'Đã thêm' : addedStatus === 'existing' ? 'Đã có trong Vocabulary' : '+ Thêm từ mới'}</button>`
          : '';
        const checkbox = typeof window.addTranslationVocabularyWord === 'function'
          ? `<input type="checkbox" data-vocab-select data-vocab-key="${escapeHtml(key)}" aria-label="Chọn ${escapeHtml(word.word)}" ${draft.selectedVocab[key] ? 'checked' : ''}>`
          : '';
        const assessment = scope === 'extracted'
          ? `<span class="tag">${escapeHtml(word.difficulty || 'Từ mới')}</span>${word.mistakes ? `<div class="muted">Common mistakes: ${escapeHtml(word.mistakes)}</div>` : ''}`
          : scope === 'source'
            ? '<span class="tag">Bạn chọn từ bài gốc</span>'
            : `<span class="${verdict === 'ok' ? 'ok' : verdict === 'wrong' ? 'major' : 'minor'}">${label}</span><div>${escapeHtml(word.note)}</div>${word.mistakes ? `<div class="muted">Common mistakes: ${escapeHtml(word.mistakes)}</div>` : ''}`;
        const removeButton = scope === 'source'
          ? `<button class="secondary" data-action="remove-source-word" data-source-word-index="${index}">Bỏ khỏi bài</button>`
          : '';
        return `<tr><td>${checkbox}</td><td><strong>${escapeHtml(word.word)}</strong><div class="muted">${escapeHtml([word.pos, word.cefr].filter(Boolean).join(' · '))}</div></td>
          <td>${escapeHtml(word.sense || word.meaningVi)}</td><td>${escapeHtml(word.rendering || word.translation || word.meaningVi)}</td><td>${assessment}</td>
          <td><a href="https://dictionary.cambridge.org/dictionary/english/${slug}" target="_blank" rel="noopener noreferrer">Cambridge</a> · <a href="https://www.ldoceonline.com/dictionary/${slug}" target="_blank" rel="noopener noreferrer">Longman</a></td><td>${addButton}${removeButton}</td></tr>`;
      }).join('');
      const bulkAction = typeof window.addTranslationVocabularyWord === 'function'
        ? `<div class="row"><button class="secondary" data-action="add-selected-vocab" data-vocab-scope="${scope}" ${selectedCount ? '' : 'disabled'}>Lưu ${selectedCount ? `${selectedCount} ` : ''}từ đã chọn vào Vocabulary</button></div>`
        : '';
      return `<div class="table-wrap"><table><thead><tr><th>Chọn</th><th>Từ</th><th>Nghĩa trong ngữ cảnh</th><th>Bản dịch</th><th>Đánh giá</th><th>Tra cứu</th><th>Vocabulary</th></tr></thead><tbody>${rows}</tbody></table></div>${bulkAction}`;
    }

    extractedVocabMarkup() {
      if (!Array.isArray(draft.extractedVocab)) return '';
      return `<section class="card"><h2>Từ mới AI chọn từ bài</h2><p class="muted">AI đã điền các trường theo mẫu Excel. Chọn những từ muốn thêm vào Vocabulary.</p>
        ${draft.extractedVocab.length ? this.vocabMarkup(draft.extractedVocab, 'extracted') : '<p class="muted">Không tìm được từ/cụm từ phù hợp.</p>'}</section>`;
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
      return `<section class="card"><h2>3. Kết quả</h2><div class="result-head"><div><div class="big">${total}</div><div class="muted">/ 100</div></div><p class="result-summary">${escapeHtml(result.summary)}</p></div>
        <div class="row"><button data-action="copy-revision">Sao chép toàn bộ bản gợi ý</button>
        <button class="secondary" data-action="export-word">Tải Word .doc · English | bản dịch của bạn | bản AI gợi ý</button><button class="secondary" data-action="save-article">Lưu bài</button></div>
        <div class="score">${scoreMarkup}</div><h3>Nhận xét từng đoạn</h3>${segmentMarkup || '<p class="muted">Không có nhận xét theo đoạn.</p>'}
        ${vocab ? `<h3>Từ vựng đối chiếu</h3><p class="muted">AI nhận xét theo cách dùng, không tra trực tiếp từ điển. Hãy kiểm chứng qua liên kết.</p>${vocab}` : ''}
        ${result.tip ? `<p><strong>Gợi ý luyện tập:</strong> ${escapeHtml(result.tip)}</p>` : ''}
        <div class="row"><button class="secondary" data-action="edit">Sửa và chấm lại</button><button class="secondary" data-action="save-article">Lưu bài</button><button class="secondary" data-action="new-article">Bài dịch mới</button></div>
        <p class="muted">Điểm số là phản hồi tham khảo do AI tạo, không thay thế đánh giá của giáo viên.</p></section>`;
    }
  }

  if (!customElements.get('translation-checker')) customElements.define('translation-checker', TranslationChecker);
})();
