import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CreativeDraft, mediaIssue } from '../src/pages/CustomizationPage';

test('preflight rejects invalid files, orientation and oversize', () => {
  assert.ok(mediaIssue('image/svg+xml', 150, 1920, 1080, false));
  assert.ok(mediaIssue('video/webm', 44_000_000, 1920, 1080, false));
  assert.ok(mediaIssue('image/jpeg', 130, 1080, 1920, false));
  assert.equal(mediaIssue('image/webp', 130, 1080, 1920, true), '');
});

test('draft is clearly transient and has no live publish action', () => {
  const html = renderToStaticMarkup(<CreativeDraft />);
  assert.match(html, /One temporary composition/);
  assert.match(html, /Gemini AI Studio/);
  assert.doesNotMatch(html, />Publish<|>Save draft</);
});

import { SupportDesk } from '../src/pages/SupportDesk';

test('support desk preserves scoped case projection and hides unselected message bodies', () => {
  const scoped = renderToStaticMarkup(<SupportDesk cases={[{
    reference: 'QA-1', topic: 'Delivery', assignedToMe: true, callbackRequested: false,
    messages: [{ sender: 'Member', text: 'private context' }], history: [],
  }]} />);
  assert.match(scoped, /QA-1/);
  assert.doesNotMatch(scoped, /private context/);
});
