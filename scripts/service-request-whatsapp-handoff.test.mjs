import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('saved service requests provide a WhatsApp handoff with the saved reference', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const start = html.indexOf('if(isCustom){', html.indexOf('async function saveEnquiry'));
  const end = html.indexOf("button.textContent=lang==='ar'?'تم حفظ الطلب'", start);
  assert.ok(start >= 0 && end > start, 'service request confirmation branch exists');
  const branch = html.slice(start, end);
  assert.match(branch, /result\.requestCode/);
  assert.match(branch, /const requestMessage=\[/);
  assert.match(branch, /Request reference:/);
  assert.match(branch, /https:\/\/wa\.me\/201554185751\?text=/);
  assert.match(branch, /encodeURIComponent\(requestMessage\)/);
  assert.match(branch, /whatsapp\.target='_blank'/);
  assert.match(branch, /whatsapp\.rel='noopener noreferrer'/);
  assert.match(branch, /panel\.append\(heading,description,code,link,whatsapp\)/);
  assert.match(branch, /not confirmed until our team issues official confirmation/i);
  assert.match(branch, /Optional: send details on WhatsApp/);
  assert.match(branch, /You may also send the prepared details on WhatsApp if you prefer/i);
  assert.doesNotMatch(branch, /send the prepared details on WhatsApp to complete your request/i);
});
