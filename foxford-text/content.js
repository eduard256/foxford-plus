(function() {
  const BUTTON_ID = 'foxford-extract-button';
  const WRAPPER_ID = 'foxford-extract-button-wrapper';
  const UNLOCK_BUTTON_ID = 'foxford-unlock-button';
  const SKIP_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'BUTTON',
    'SVG',
    'PATH',
    'DEFS',
    'G',
    'TITLE',
    'META',
    'LINK',
    'CANVAS'
  ]);
  function init() {
    attemptInsertButton();

    const observer = new MutationObserver(() => {
      if (!document.getElementById(BUTTON_ID)) {
        attemptInsertButton();
        return;
      }

      const wrapper = document.getElementById(WRAPPER_ID);
      const hasProtectedInputs = shouldShowUnlockButton();
      const unlockButton = document.getElementById(UNLOCK_BUTTON_ID);

      if (hasProtectedInputs && wrapper && !unlockButton) {
        wrapper.appendChild(createUnlockButton());
      }

      if (!hasProtectedInputs && unlockButton) {
        unlockButton.remove();
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
  }

  function attemptInsertButton() {
    const anchor = findFirstTaskBlock();
    if (!anchor) {
      return false;
    }

    if (document.getElementById(BUTTON_ID)) {
      return true;
    }

    const wrapper = document.createElement('div');
    wrapper.id = WRAPPER_ID;
    wrapper.style.display = 'flex';
    wrapper.style.justifyContent = 'flex-end';
    wrapper.style.margin = '16px 0';
    wrapper.style.gap = '12px';

    const button = document.createElement('button');
    button.id = BUTTON_ID;
    button.type = 'button';
    button.className = 'foxford-extract-button Button__Root-ui__sc-16o31r2-0 dTJvBd fox-Button styled__Button-icqoVv cWyjfF custom-button';

    const buttonLabel = document.createElement('span');
    buttonLabel.className = 'Text__Root-ui__sc-s2fogy-0 jkbKzm fox-Text fox-Button__content';
    buttonLabel.textContent = 'Извлечь';
    button.appendChild(buttonLabel);

    button.addEventListener('click', async () => {
      button.disabled = true;
      const originalText = buttonLabel.textContent;
      buttonLabel.textContent = 'Извлекаю...';

      try {
        const extracted = extractAllText();
        if (!extracted) {
          buttonLabel.textContent = 'Текст не найден';
          return;
        }

        await copyToClipboard(extracted);
        buttonLabel.textContent = 'Скопировано!';
      } catch (error) {
        console.error('[foxford-extractor] Ошибка при извлечении', error);
        buttonLabel.textContent = 'Ошибка';
      } finally {
        setTimeout(() => {
          button.disabled = false;
          buttonLabel.textContent = originalText;
        }, 1500);
      }
    });

    const parent = anchor.parentElement || anchor;
    parent.insertBefore(wrapper, anchor);
    wrapper.appendChild(button);

    if (shouldShowUnlockButton()) {
      const unlockButton = createUnlockButton();
      wrapper.appendChild(unlockButton);
    }

    return true;
  }

  function createUnlockButton() {
    const button = document.createElement('button');
    button.id = UNLOCK_BUTTON_ID;
    button.type = 'button';
    button.className = 'foxford-unlock-button Button__Root-ui__sc-16o31r2-0 hlGufo fox-Button styled__Button-icqoVv cWyjfF custom-button';

    const label = document.createElement('span');
    label.className = 'Text__Root-ui__sc-s2fogy-0 jkbKzm fox-Text fox-Button__content';
    label.textContent = 'Снять защиту ввода';
    button.appendChild(label);

    button.addEventListener('click', () => {
      disableInputProtection();
      button.disabled = true;
      const originalText = label.textContent;
      label.textContent = 'Готово';

      setTimeout(() => {
        button.disabled = false;
        label.textContent = originalText;
      }, 1500);
    });

    return button;
  }

  function shouldShowUnlockButton() {
    const inputs = Array.from(document.querySelectorAll('input[type="text"][name^="questions["]'));
    return inputs.some(input => input.offsetParent !== null);
  }

  function findFirstTaskBlock() {
    const selectors = [
      '#taskContentInAttestationTrainingTask',
      '#taskContentInTaskView',
      '#taskContentInTask',
      '#taskContentInHomeworkTask',
      '[id^="taskContentIn"]',
      '.styled__TaskContent-hlNiJP',
      '.HomeworkTask_taskContent',
      '.TaskContent_task-content'
    ];

    for (const selector of selectors) {
      const node = document.querySelector(selector);
      if (node) {
        const block = findTaskWrapper(node);
        if (block) {
          return block;
        }
        return node;
      }
    }

    const form = document.querySelector('form[id^="task-"], form[action*="/tasks/"]');
    if (form) {
      return findTaskWrapper(form) || form;
    }

    return null;
  }

  function findTaskWrapper(element) {
    if (!element) {
      return null;
    }

    const selectors = [
      '.fox-Paper',
      '.Paper__Root-ui__sc-1tlpowq-0',
      '.styled-paper__Paper-eXxKXy',
      '.Task_task-card',
      '.HomeworkTask_task'
    ];

    for (const selector of selectors) {
      const wrapper = element.closest(selector);
      if (wrapper) {
        return wrapper;
      }
    }

    return null;
  }

  function collectTaskBlocks() {
    const blocks = [];
    const seen = new Set();

    const forms = document.querySelectorAll('form[id^="task-"], form[action*="/tasks/"]');
    forms.forEach(form => {
      const block = findTaskWrapper(form) || form;
      if (block && !seen.has(block)) {
        seen.add(block);
        blocks.push(block);
      }
    });

    if (!blocks.length) {
      const fallbacks = document.querySelectorAll('#taskContentInAttestationTrainingTask, #taskContentInTaskView, #taskContentInTask, #taskContentInHomeworkTask, [id^="taskContentIn"], .styled__TaskContent-hlNiJP');
      fallbacks.forEach(node => {
        const block = findTaskWrapper(node) || node;
        if (block && !seen.has(block)) {
          seen.add(block);
          blocks.push(block);
        }
      });
    }

    return blocks.length ? blocks : [document.body];
  }

  function extractAllText() {
    const blocks = collectTaskBlocks();
    const parts = [];

    blocks.forEach((block, index) => {
      const text = normalizeOutput(getNodeText(block)).trim();
      if (text) {
        const prefix = blocks.length > 1 ? `Задание ${index + 1}:\n` : '';
        parts.push(prefix + text);
      }
    });

    const combined = parts.join('\n\n').replace(/\n{3,}/g, '\n\n');
    return stripProtectedMarkers(combined).trim();
  }

  function normalizeOutput(text) {
    return text
      .replace(/\u00A0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n');
  }

  function stripProtectedMarkers(text) {
    return text.replace(/\$/g, '');
  }

  function getNodeText(node) {
    if (!node) {
      return '';
    }

    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent.replace(/\s+/g, ' ').trim();
      return text ? text + '\n' : '';
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }

    const el = node;

    if (el.id === BUTTON_ID || el.id === WRAPPER_ID || el.id === UNLOCK_BUTTON_ID || el.closest(`#${WRAPPER_ID}`)) {
      return '';
    }

    if (SKIP_TAGS.has(el.tagName)) {
      return '';
    }

    if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') {
      return '';
    }

    if (el !== document.body && el.offsetParent === null && !isMathContainer(el)) {
      return '';
    }

    if (shouldSkipByClass(el)) {
      return '';
    }

    const mathExpression = getMathExpression(el);
    if (mathExpression) {
      return mathExpression;
    }

    if (el.tagName === 'IMG') {
      return formatImage(el);
    }

    if (el.tagName === 'BR' || el.tagName === 'HR') {
      return '\n';
    }

    if (el.tagName === 'INPUT') {
      const inputDesc = describeInput(el);
      return inputDesc ? inputDesc + '\n' : '';
    }

    if (el.tagName === 'TEXTAREA') {
      const textareaDesc = describeTextarea(el);
      return textareaDesc ? textareaDesc + '\n' : '';
    }

    if (el.tagName === 'SELECT') {
      const selectDesc = describeSelect(el);
      return selectDesc ? selectDesc + '\n' : '';
    }

    let result = '';
    el.childNodes.forEach(child => {
      result += getNodeText(child);
    });

    return result;
  }

  function shouldSkipByClass(element) {
    const className = element.className;
    if (!className || typeof className !== 'string') {
      return false;
    }

    const skipMarkers = [
      'fox-Button',
      'Button__Root',
      'AttemptsInfo',
      'XpInfo',
      'styled__Answer',
      'TaskNavigation',
      'TaskControls',
      'TaskFooter',
      'TaskProgress',
      'RightButtons',
      'LeftButtons',
      'GainInfo',
      'fox-Notification',
      'fox-Toast',
      'timer',
      'breadcrumbs',
      'Header',
      'Footer',
      'Sidebar'
    ];

    return skipMarkers.some(marker => className.includes(marker));
  }

  function isMathContainer(element) {
    return element.tagName === 'MJX-CONTAINER' ||
      (element.classList && element.classList.contains('MathJax_SVG'));
  }

  function getMathExpression(element) {
    if (!isMathContainer(element)) {
      return '';
    }

    const expression = element.getAttribute('data-expression');
    if (!expression) {
      return '';
    }

    const trimmed = expression.trim();
    return trimmed ? `${trimmed}\n` : '';
  }

  function formatImage(img) {
    const rawSrc = img.getAttribute('src') || img.getAttribute('data-src') || '';
    const src = resolveUrl(rawSrc);
    if (!src) {
      return '';
    }

    const width = img.naturalWidth || img.width || 0;
    const height = img.naturalHeight || img.height || 0;

    if ((width && width <= 32 && height && height <= 32) || img.closest('button')) {
      return '';
    }

    const altText = (img.getAttribute('alt') || img.getAttribute('title') || '').trim();
    const details = altText ? ` - ${altText}` : '';

    return `[Изображение: ${src}${details}]\n`;
  }

  function describeInput(input) {
    const type = (input.type || 'text').toLowerCase();
    if (['hidden', 'submit', 'button', 'radio', 'checkbox', 'image', 'file', 'reset'].includes(type)) {
      return '';
    }

    const value = (input.value || '').trim();
    const placeholder = (input.placeholder || '').trim();
    const descriptor = value || placeholder;

    if (!descriptor) {
      return '[Поле для ответа]';
    }

    return `[Поле для ответа: ${descriptor}]`;
  }

  function describeTextarea(textarea) {
    const value = (textarea.value || '').trim();
    const placeholder = (textarea.getAttribute('placeholder') || '').trim();
    const descriptor = value || placeholder;

    if (!descriptor) {
      return '[Поле для развернутого ответа]';
    }

    return `[Поле для развернутого ответа: ${descriptor}]`;
  }

  function describeSelect(select) {
    if (!select.options || !select.options.length) {
      return '';
    }

    const selectedOptions = Array.from(select.selectedOptions || [])
      .map(option => option.textContent.trim())
      .filter(Boolean);

    if (selectedOptions.length) {
      return `[Выбор: ${selectedOptions.join(', ')}]`;
    }

    const placeholders = Array.from(select.options)
      .slice(0, 3)
      .map(option => option.textContent.trim())
      .filter(Boolean);

    if (!placeholders.length) {
      return '';
    }

    return `[Варианты выбора: ${placeholders.join(', ')}]`;
  }

  function resolveUrl(src) {
    if (!src) {
      return '';
    }

    try {
      const url = new URL(src, window.location.href);
      return url.href;
    } catch (error) {
      return src;
    }
  }

  function disableInputProtection() {
    const fields = document.querySelectorAll('input, textarea');

    fields.forEach(field => {
      field.onpaste = null;

      const element = field;
      if (element.dataset && element.dataset.foxfordUnlockBound === '1') {
        return;
      }

      field.addEventListener('paste', stopPropagation, true);
      field.addEventListener('beforeinput', stopPropagation, true);
      field.addEventListener('keydown', stopPropagation, true);

      if (element.dataset) {
        element.dataset.foxfordUnlockBound = '1';
      }
    });

    console.log('[foxford-extractor] Ограничения на вставку отключены');
  }

  function stopPropagation(event) {
    event.stopPropagation();
  }

  async function copyToClipboard(text) {
    if (!text) {
      return;
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';

    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
