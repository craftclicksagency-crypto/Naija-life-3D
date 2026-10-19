/**
 * Small shared helpers for the geo command-line scripts.
 *
 *  parseArgs  accepts "--key value" and "--key=value", and rejects unknown options and options missing their value
 *             (a silently ignored "--requre" or "--out --no-publish" costs the owner a confusing run).
 *  parseJson  decodes a JSON file the way Windows writes it: UTF-8 with or without a BOM, or UTF-16 (what PowerShell 5.1's ">"
 *             produces), and says plainly what is wrong with it instead of throwing a stack trace.
 */

import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * True when the module is the script node was started with. Compares real paths, so it still works when the script is
 * reached through a symlink or junction, or with a different drive-letter case on Windows.
 */
export function isMain(metaUrl) {
  if (!process.argv[1]) return false;
  try { return realpathSync.native(fileURLToPath(metaUrl)) === realpathSync.native(process.argv[1]); } catch { return false; }
}

/** Overpass answers HTTP 200 with a "remark" when a query fails; these are the remarks that mean "no usable data". */
export const isOverpassErrorRemark = (remark) => typeof remark === 'string' && /runtime error|timed out|out of memory|too many requests|rate[ _]limit|\berror\b/i.test(remark);

/** Visible text of an HTML error page, so a rejected query can be diagnosed. */
export const htmlText = (html, max = 300) => String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** @param {string[]} argv process.argv.slice(2)  @param {{values?:string[], flags?:string[], positional?:number}} spec */
export function parseArgs(argv, { values = [], flags = [], positional = 0 } = {}) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const eq = a.indexOf('=');
    const key = (eq > 0 ? a.slice(2, eq) : a.slice(2));
    if (flags.includes(key)) {
      if (eq > 0) throw new Error(`option --${key} does not take a value`);
      out[key] = true;
    } else if (values.includes(key)) {
      const v = eq > 0 ? a.slice(eq + 1) : argv[++i];
      if (v === undefined || v.trim() === '' || (eq < 0 && v.startsWith('--'))) throw new Error(`option --${key} needs a value`);
      out[key] = v;
    } else {
      throw new Error(`unknown option ${a.split('=')[0]} (known: ${[...values, ...flags].map((k) => `--${k}`).join(', ') || 'none'})`);
    }
  }
  if (out._.length > positional) throw new Error(`unexpected argument "${out._[positional]}"`);
  return out;
}

/** @param {Buffer} buf @param {string} label used in messages */
export function parseJson(buf, label) {
  let text;
  if (buf[0] === 0xff && buf[1] === 0xfe) text = buf.subarray(2).toString('utf16le');
  else if (buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.from(buf.subarray(2));
    swapped.swap16();
    text = swapped.toString('utf16le');
  } else text = buf.toString('utf8').replace(/^\uFEFF/, '');
  try {
    return JSON.parse(text);
  } catch (err) {
    const start = text.slice(0, 160).replace(/\s+/g, ' ');
    throw new Error(`${label} is not valid JSON (${err.message}). It probably holds an error page or a cut-off download. First characters:\n  ${start}\nDelete it and download again.`);
  }
}
