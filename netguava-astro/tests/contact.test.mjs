import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const content = new URL('../src/content/', import.meta.url);
const forms = {
  'contact.html': 'Let&#39;s Connect - Contact',
  'custom-web-app-development.html': 'Let&#39;s Connect - Custom Web App Development',
  'online-marketing.html': 'Where Do I Start? - Online Marketing',
  'wordpress-support.html': 'Where Do I Start? - WordPress Support',
  'wordpress-support__plan-comparison.html': 'WordPress Support Plan Comparison',
  'website-builds-for-designers.html': 'Learn More - Website Builds for Designers',
};

test('all contact forms submit the expected fields to the forms service', () => {
  const found = [];
  for (const file of readdirSync(content).filter(name => name.endsWith('.html'))) {
    const html = readFileSync(new URL(file, content), 'utf8');
    const matches = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gi)];
    if (!matches.length) continue;
    found.push(file);
    assert.equal(matches.length, 1, file);
    const form = matches[0][0];
    assert.match(form, /<form\b[^>]*action="\/api\/public\/forms\/contact"[^>]*method="post"/i, file);
    assert.ok(form.includes(`name="subject" type="hidden" value="${forms[file]}"`), file);
    assert.match(form, /name="_redirect" type="hidden" value="\/thanks"/, file);
    assert.match(form, /<div class="form-field-extra" aria-hidden="true"><label>Company name <input type="text" name="company_name" value="" tabindex="-1" autocomplete="off"\/><\/label><\/div>/, file);
    for (const name of ['name', 'email', 'message']) {
      assert.match(form, new RegExp(`name="${name}"[^>]*required=""`), `${file}: ${name}`);
    }
    assert.doesNotMatch(form, /name="input_\d+"|type="file"|data-contact-form|akismet-fields-container/, file);
    if (file.includes('wordpress-support') || file === 'online-marketing.html') {
      assert.equal((form.match(/name="plan" required="" type="radio"/g) || []).length, 3, file);
      assert.match(form, /name="service" type="hidden" value="[^"]+"/, file);
    }
  }
  assert.deepEqual(found.sort(), Object.keys(forms).sort());
});

test('designer form provides an optional file sharing URL', () => {
  const html = readFileSync(new URL('website-builds-for-designers.html', content), 'utf8');
  assert.match(html, /name="file_url" type="url" aria-describedby="file_url_note"/);
  assert.match(html, /Google Drive, Dropbox, OneDrive, or WeTransfer/);
  assert.match(html, /please email the file to us/);
});

test('form submits normally and its extra field is hidden', () => {
  const js = readFileSync(new URL('../public/js/site.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../public/css/site.css', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /data-contact-form|send-contact\.php/);
  assert.match(css, /\.form-field-extra\s*\{[^}]*position:\s*absolute;[^}]*left:\s*-10000px;[^}]*overflow:\s*hidden;/);
  assert.ok(readFileSync(new URL('../src/pages/thanks.astro', import.meta.url), 'utf8').includes('Your message has been sent.'));
});
