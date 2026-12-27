/**
 * Dogear — Daily 6:00 AM Saved Words Digest (Google Apps Script)
 *
 * Sends 4 saved vocabulary words from your Dogear account every morning at 6:00 AM
 * in the format:
 *   Word — Clear meaning — Engaging paragraph using the word
 *
 * Uses:
 *   - Supabase REST API (read-only against public.word_definitions and public.books)
 *   - Gemini API (`gemini-flash-latest` by default; configurable via GEMINI_MODEL)
 *   - Gmail / MailApp (native to Google Apps Script — no SMTP password needed!)
 *
 * Required Script Properties (Project Settings → Script Properties):
 *   - SUPABASE_URL        e.g. https://your-project-ref.supabase.co
 *   - SUPABASE_SECRET_KEY your sb_secret_... key (or legacy service_role JWT)
 *   - DOGEAR_USER_ID      your UUID from Supabase Auth → Users
 *   - GEMINI_API_KEY      your Google AI Studio Gemini API key
 *   - RECIPIENT_EMAIL     where the daily digest should be delivered
 *
 * Optional Script Properties:
 *   - GEMINI_MODEL        defaults to "gemini-flash-latest"
 *   - WORDS_PER_EMAIL     defaults to "4"
 */

var DEFAULT_GEMINI_MODEL = 'gemini-flash-latest';
var DEFAULT_WORDS_PER_EMAIL = 4;
var SENT_IDS_PROPERTY = 'SENT_WORD_IDS_JSON';

function getConfig_() {
  var props = PropertiesService.getScriptProperties();
  var supabaseUrl = (props.getProperty('SUPABASE_URL') || '').trim().replace(/\/+$/, '');
  var supabaseKey = (
    props.getProperty('SUPABASE_SECRET_KEY') ||
    props.getProperty('SUPABASE_SERVICE_ROLE_KEY') ||
    ''
  ).trim();
  var userId = (props.getProperty('DOGEAR_USER_ID') || '').trim();
  var geminiKey = (props.getProperty('GEMINI_API_KEY') || '').trim();
  var recipientEmail = (props.getProperty('RECIPIENT_EMAIL') || '').trim();
  var geminiModel = (props.getProperty('GEMINI_MODEL') || DEFAULT_GEMINI_MODEL).trim();
  var rawCount = parseInt(props.getProperty('WORDS_PER_EMAIL') || String(DEFAULT_WORDS_PER_EMAIL), 10);
  var wordsPerEmail = isNaN(rawCount) || rawCount < 1 ? DEFAULT_WORDS_PER_EMAIL : Math.min(rawCount, 12);

  var missing = [];
  if (!supabaseUrl) missing.push('SUPABASE_URL');
  if (!supabaseKey) missing.push('SUPABASE_SECRET_KEY');
  if (!userId) missing.push('DOGEAR_USER_ID');
  if (!geminiKey) missing.push('GEMINI_API_KEY');
  if (!recipientEmail) missing.push('RECIPIENT_EMAIL');

  if (missing.length > 0) {
    throw new Error('Missing required Script Properties: ' + missing.join(', '));
  }

  return {
    supabaseUrl: supabaseUrl,
    supabaseKey: supabaseKey,
    userId: userId,
    geminiKey: geminiKey,
    recipientEmail: recipientEmail,
    geminiModel: geminiModel,
    wordsPerEmail: wordsPerEmail,
  };
}

/**
 * Supports both Supabase's modern `sb_secret_...` keys (apikey header ONLY —
 * never pass sb_secret_ as Bearer) and legacy `service_role` JWT keys.
 */
function buildSupabaseHeaders_(apiKey) {
  var headers = {
    apikey: apiKey,
    Accept: 'application/json',
  };
  if (apiKey.indexOf('sb_') !== 0) {
    headers.Authorization = 'Bearer ' + apiKey;
  }
  return headers;
}

function fetchSavedWords_(config) {
  var url =
    config.supabaseUrl +
    '/rest/v1/word_definitions?user_id=eq.' +
    encodeURIComponent(config.userId) +
    '&select=id,book_id,page_number,word,meanings,created_at' +
    '&order=created_at.asc';

  var res = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: buildSupabaseHeaders_(config.supabaseKey),
    muteHttpExceptions: true,
  });

  var code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error('Supabase word_definitions request failed (HTTP ' + code + '): ' + res.getContentText());
  }

  var rows = JSON.parse(res.getContentText());
  return Array.isArray(rows) ? rows : [];
}

function fetchBookTitles_(config) {
  var url =
    config.supabaseUrl +
    '/rest/v1/books?user_id=eq.' +
    encodeURIComponent(config.userId) +
    '&select=id,title';

  var res = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: buildSupabaseHeaders_(config.supabaseKey),
    muteHttpExceptions: true,
  });

  var map = {};
  if (res.getResponseCode() >= 200 && res.getResponseCode() < 300) {
    var rows = JSON.parse(res.getContentText());
    if (Array.isArray(rows)) {
      for (var i = 0; i < rows.length; i += 1) {
        map[rows[i].id] = rows[i].title || '';
      }
    }
  }
  return map;
}

function loadSentIds_() {
  var raw = PropertiesService.getScriptProperties().getProperty(SENT_IDS_PROPERTY);
  if (!raw) return {};
  try {
    var arr = JSON.parse(raw);
    var map = {};
    if (Array.isArray(arr)) {
      for (var i = 0; i < arr.length; i += 1) {
        map[arr[i]] = true;
      }
    }
    return map;
  } catch (e) {
    return {};
  }
}

function saveSentIds_(idMap) {
  var keys = Object.keys(idMap);
  PropertiesService.getScriptProperties().setProperty(SENT_IDS_PROPERTY, JSON.stringify(keys));
}

function pickDailyWords_(allWords, count) {
  if (!allWords || allWords.length === 0) {
    return { picked: [], nextSentIds: {} };
  }

  var sentMap = loadSentIds_();
  var unsent = [];
  for (var i = 0; i < allWords.length; i += 1) {
    if (!sentMap[allWords[i].id]) {
      unsent.push(allWords[i]);
    }
  }

  // Once every word has been emailed, start a fresh cycle cleanly.
  if (unsent.length === 0) {
    sentMap = {};
    unsent = allWords.slice();
  }

  // Shuffle unsent candidates so each morning feels varied.
  for (var j = unsent.length - 1; j > 0; j -= 1) {
    var k = Math.floor(Math.random() * (j + 1));
    var tmp = unsent[j];
    unsent[j] = unsent[k];
    unsent[k] = tmp;
  }

  var picked = [];
  var seenWords = {};
  for (var p = 0; p < unsent.length && picked.length < count; p += 1) {
    var norm = String(unsent[p].word || '').trim().toLowerCase();
    if (!norm || seenWords[norm]) continue;
    seenWords[norm] = true;
    picked.push(unsent[p]);
    sentMap[unsent[p].id] = true;
  }

  return { picked: picked, nextSentIds: sentMap };
}

function extractFallbackMeaning_(row) {
  var meanings = row && row.meanings;
  if (Array.isArray(meanings) && meanings.length > 0) {
    var defs = meanings[0] && meanings[0].definitions;
    if (Array.isArray(defs) && defs.length > 0 && defs[0].definition) {
      return String(defs[0].definition).trim();
    }
  }
  return 'Review this word from your reading list.';
}

function generateWithGemini_(config, pickedWords) {
  var wordListText = pickedWords
    .map(function (item, idx) {
      return idx + 1 + '. ' + item.word;
    })
    .join('\n');

  var prompt = [
    'You are preparing a calm, clear morning vocabulary email for a book reader.',
    'For each word below, return a fresh, crystal-clear everyday meaning (do NOT quote a dictionary verbatim; explain it plainly in 1 concise sentence) and a natural, memorable 3-to-4-sentence paragraph that uses the exact word naturally in context.',
    '',
    'Words:',
    wordListText,
    '',
    'Respond with valid JSON ONLY matching this exact schema:',
    '{ "items": [ { "word": "...", "meaning": "...", "paragraph": "..." } ] }',
  ].join('\n');

  var url =
    'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(config.geminiModel) +
    ':generateContent';

  var payload = {
    contents: [
      {
        parts: [{ text: prompt }],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
    },
  };

  var res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-goog-api-key': config.geminiKey,
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });

  var code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error('Gemini API request failed (HTTP ' + code + '): ' + res.getContentText());
  }

  var body = JSON.parse(res.getContentText());
  var rawText =
    body &&
    body.candidates &&
    body.candidates[0] &&
    body.candidates[0].content &&
    body.candidates[0].content.parts &&
    body.candidates[0].content.parts[0] &&
    body.candidates[0].content.parts[0].text;

  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  var cleaned = String(rawText)
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  var parsed = JSON.parse(cleaned);
  var items = parsed && Array.isArray(parsed.items) ? parsed.items : [];

  var byWord = {};
  for (var i = 0; i < items.length; i += 1) {
    var key = String(items[i].word || '').trim().toLowerCase();
    if (key) {
      byWord[key] = items[i];
    }
  }
  return byWord;
}

function escapeHtml_(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeRegex_(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlightWordInHtml_(paragraph, word) {
  var escaped = escapeHtml_(paragraph);
  var safeWord = escapeHtml_(word).trim();
  if (!safeWord) return escaped;
  var re = new RegExp('\\b(' + escapeRegex_(safeWord) + ')\\b', 'gi');
  return escaped.replace(
    re,
    '<strong style="color:#7c4a2d;background:#efe3d8;padding:0 3px;border-radius:3px;">$1</strong>',
  );
}

function buildEmailContent_(entries) {
  var dateLabel = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'EEE, MMM d');
  var subject = 'Dogear Morning Words — ' + dateLabel;

  var plainLines = ['Dogear Morning Words (' + dateLabel + ')', ''];
  var cardHtmlParts = [];

  for (var i = 0; i < entries.length; i += 1) {
    var item = entries[i];
    var displayWord = item.word.charAt(0).toUpperCase() + item.word.slice(1);
    var sourceMeta = item.bookTitle
      ? item.bookTitle + (item.pageNumber ? ' · p. ' + item.pageNumber : '')
      : item.pageNumber
        ? 'Page ' + item.pageNumber
        : '';

    plainLines.push(displayWord + ' — ' + item.meaning);
    plainLines.push(item.paragraph);
    if (sourceMeta) plainLines.push('(' + sourceMeta + ')');
    plainLines.push('');

    cardHtmlParts.push(
      '<div style="background:#ffffff;border:1px solid #e2ddd2;border-radius:14px;padding:18px 20px;margin-bottom:14px;">' +
        '<div style="font-size:18px;font-weight:700;color:#1f1e1b;margin-bottom:6px;">' +
          escapeHtml_(displayWord) +
          (sourceMeta
            ? ' <span style="font-size:11px;font-weight:500;color:#5c584f;">· ' + escapeHtml_(sourceMeta) + '</span>'
            : '') +
        '</div>' +
        '<p style="margin:0 0 10px 0;font-size:14px;line-height:1.5;color:#7c4a2d;font-weight:600;">' +
          escapeHtml_(item.meaning) +
        '</p>' +
        '<p style="margin:0;font-size:14px;line-height:1.65;color:#3b372f;">' +
          highlightWordInHtml_(item.paragraph, item.word) +
        '</p>' +
      '</div>',
    );
  }

  plainLines.push('Happy reading,');
  plainLines.push('Dogear — https://dogear-32p.pages.dev/');

  var htmlBody =
    '<!doctype html><html><body style="margin:0;padding:24px;background:#f8f6f1;font-family:Inter,Arial,sans-serif;color:#1f1e1b;">' +
      '<div style="max-width:580px;margin:0 auto;">' +
        '<div style="margin-bottom:18px;">' +
          '<div style="font-family:Georgia,serif;font-size:22px;font-weight:700;color:#1f1e1b;">Dogear Morning Words</div>' +
          '<div style="font-size:12px;color:#5c584f;margin-top:2px;">' +
            escapeHtml_(dateLabel) + ' · ' + entries.length + ' saved word' + (entries.length === 1 ? '' : 's') + ' from your bookshelf' +
          '</div>' +
        '</div>' +
        cardHtmlParts.join('') +
        '<div style="margin-top:20px;font-size:12px;color:#5c584f;text-align:center;">' +
          'Happy reading · <a href="https://dogear-32p.pages.dev/" style="color:#7c4a2d;text-decoration:none;">Open Dogear</a>' +
        '</div>' +
      '</div>' +
    '</body></html>';

  return {
    subject: subject,
    plainBody: plainLines.join('\n'),
    htmlBody: htmlBody,
  };
}

function buildDigestEntries_(config, picked, bookTitles) {
  var geminiMap = {};
  try {
    geminiMap = generateWithGemini_(config, picked);
  } catch (err) {
    Logger.log('Gemini generation failed; falling back to saved definitions: ' + err);
  }

  var entries = [];
  for (var i = 0; i < picked.length; i += 1) {
    var row = picked[i];
    var word = String(row.word || '').trim();
    var generated = geminiMap[word.toLowerCase()];
    entries.push({
      word: word,
      meaning:
        generated && generated.meaning
          ? String(generated.meaning).trim()
          : extractFallbackMeaning_(row),
      paragraph:
        generated && generated.paragraph
          ? String(generated.paragraph).trim()
          : 'Could not generate a practice paragraph today — try recalling a sentence with "' + word + '" from your book.',
      bookTitle: bookTitles[row.book_id] || '',
      pageNumber: row.page_number || null,
    });
  }
  return entries;
}

/**
 * Main daily function — attach this to a 6:00 AM time-driven trigger.
 */
function sendDailyMeaningsDigest() {
  var config = getConfig_();
  var allWords = fetchSavedWords_(config);
  if (allWords.length === 0) {
    Logger.log('No saved words found for user ' + config.userId + '. Skipping email.');
    return;
  }

  var bookTitles = fetchBookTitles_(config);
  var selection = pickDailyWords_(allWords, config.wordsPerEmail);
  var entries = buildDigestEntries_(config, selection.picked, bookTitles);
  var email = buildEmailContent_(entries);

  MailApp.sendEmail({
    to: config.recipientEmail,
    subject: email.subject,
    body: email.plainBody,
    htmlBody: email.htmlBody,
    name: 'Dogear Reading Digest',
  });

  saveSentIds_(selection.nextSentIds);
  Logger.log('Sent daily digest with ' + entries.length + ' word(s) to ' + config.recipientEmail + '.');
}

/**
 * Dry-run preview — logs the generated email without sending or advancing rotation history.
 */
function previewDailyMeaningsDigest() {
  var config = getConfig_();
  var allWords = fetchSavedWords_(config);
  if (allWords.length === 0) {
    Logger.log('No saved words found.');
    return;
  }
  var bookTitles = fetchBookTitles_(config);
  var selection = pickDailyWords_(allWords, config.wordsPerEmail);
  var entries = buildDigestEntries_(config, selection.picked, bookTitles);
  var email = buildEmailContent_(entries);
  Logger.log('SUBJECT: ' + email.subject);
  Logger.log(email.plainBody);
}

/**
 * Clears rotation history so all saved words become eligible again.
 */
function resetDigestHistory() {
  PropertiesService.getScriptProperties().deleteProperty(SENT_IDS_PROPERTY);
  Logger.log('Digest rotation history cleared.');
}

/**
 * Run this once manually to install a daily 6:00 AM trigger in your Apps Script project timezone.
 */
function installDaily6amTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i += 1) {
    if (triggers[i].getHandlerFunction() === 'sendDailyMeaningsDigest') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('sendDailyMeaningsDigest').timeBased().everyDays(1).atHour(6).create();
  Logger.log('Daily 6:00 AM trigger installed for sendDailyMeaningsDigest (timezone: ' + Session.getScriptTimeZone() + ').');
}
