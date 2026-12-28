import React from 'react';
import { Link, useSearch } from 'wouter';
import { withEditorialTrip } from '@shared/editorialTripContext';
import { articleHeadings } from '@shared/articleNavigation';
import { parsePhotoBlock } from '@shared/articlePhotos';
import { cdnSrcSet, cdnVariant } from '@/lib/images';

type LinkAction = 'source' | 'guide' | 'homes';
export function renderInline(text: string, search = '', onLink?: (action:LinkAction, targetPath?:string)=>void): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)]+)\)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index));
    const key = match.index;
    if (match[1]) {
      parts.push(<strong key={key} className="text-[#1A1A18] font-semibold">{renderInline(match[1],search,onLink)}</strong>);
    } else {
      const href = match[3].replace(/^\/(en|pt|fr|es|it|fi|de|nl|sv)(?=\/)/, '');
      const className = 'text-pa-gold-aa underline underline-offset-2 hover:text-[#1A1A18] transition-colors';
      if (/^https?:\/\//.test(href)) {
        parts.push(<a key={key} href={href} onClick={()=>onLink?.('source')} className={className} target="_blank" rel="noopener noreferrer">{match[2]}</a>);
      } else if (href.startsWith('/') && !href.startsWith('//')) {
        parts.push(<Link key={key} href={withEditorialTrip(href,search)} onClick={()=>onLink?.(href.startsWith('/homes') ? 'homes' : 'guide', href.split(/[?#]/)[0])} className={className}>{match[2]}</Link>);
      } else {
        parts.push(match[2]);
      }
    }
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}

export default function ArticleBody({ content, onLink, tablePropertyCtas = false, alignedEditorial = false }: { content: string; onLink?: (action:LinkAction, targetPath?:string)=>void; tablePropertyCtas?: boolean; alignedEditorial?: boolean }) {
  const search = useSearch();
  const headings = articleHeadings(content);
  const inline = (text:string) => renderInline(text,search,onLink);
  return <div className="prose prose-lg max-w-none">
    {content.split(/\n\s*\n/).map((block, index) => {
      const text = block.trim();
      if (!text) return null;
      // Native, keyboard-accessible disclosure. No open attribute: closed initially.
      const faq = text.match(/^:::faq\n([^\n]+)\n([\s\S]+)$/);
      if (faq) return <details key={index} className="group border-b border-[#C7C4B9] first:border-t">
        <summary className="list-none [&::-webkit-details-marker]:hidden flex items-center justify-between gap-6 py-5 cursor-pointer font-display text-xl md:text-2xl text-[#1A1A18] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">
          <span>{inline(faq[1])}</span>
          <span aria-hidden="true" className="relative w-4 h-4 shrink-0 before:absolute before:left-0 before:top-1/2 before:w-4 before:h-px before:bg-current after:absolute after:top-0 after:left-1/2 after:h-4 after:w-px after:bg-current group-open:after:opacity-0" />
        </summary>
        <div className="pb-5 pr-8 text-pa-earth leading-relaxed">{inline(faq[2])}</div>
      </details>;
      const photo = parsePhotoBlock(text);
      if (photo) {
        const resize = cdnVariant(photo.src);
        // Editorial split card: image, caption, bold title, then one or more text/CTA lines.
        // Existing photo-only blocks keep their original full-width layout.
        const photoLines = text.split('\n');
        const splitHeading = photoLines[2]?.match(/^\*\*(.+)\*\*$/);
        if (splitHeading && photoLines.length >= 4) {
          const imageIsPortrait = photo.src.endsWith('/private-chef.webp');
          return <div key={index} className={imageIsPortrait
            ? "my-10 grid grid-cols-1 md:grid-cols-[minmax(0,0.84fr)_minmax(0,1.16fr)] gap-6 lg:gap-11 items-start lg:relative lg:left-1/2 lg:-translate-x-1/2 lg:w-[calc(100vw-64px)] lg:max-w-[1000px]"
            : "my-10 grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8 items-center"}>
            <figure className="my-0 min-w-0">
              <img src={resize ? resize(1280) : photo.src}
                srcSet={cdnSrcSet(photo.src, [640, 960, 1280]) || undefined}
                sizes={imageIsPortrait ? "(min-width: 1024px) 402px, (min-width: 768px) 300px, 100vw" : "(min-width: 768px) 352px, 100vw"}
                alt={photo.alt} width={imageIsPortrait ? 750 : 1200} height={imageIsPortrait ? 1000 : 675}
                loading="lazy" decoding="async"
                className={`w-full h-auto ${imageIsPortrait ? 'object-contain' : 'aspect-video object-cover'} bg-[#F5F1EB]`} />
              <figcaption className="mt-3 text-sm text-pa-stone">{inline(photoLines[1])}</figcaption>
            </figure>
            <div className="min-w-0">
              {!imageIsPortrait && <h3 className="text-[#1A1A18] font-display text-2xl md:text-3xl mt-0 mb-4">{inline(splitHeading[1])}</h3>}
              {photoLines.slice(3).filter(Boolean).map((line, i) => {
                const cta = line.match(/^\[([^\]]+)\]\((\/homes\/[a-z0-9-]+)\)$/);
                return cta ? <Link key={i} href={withEditorialTrip(cta[2], search)}
                  className="mt-5 py-3 text-sm font-medium flex items-center justify-between border-b border-[#C7C4B9] text-[#1A1A18] no-underline"
                  onClick={() => onLink?.('homes', cta[2])}>{cta[1]}<span aria-hidden="true">↗</span></Link>
                  : <p key={i} className={`text-pa-earth leading-relaxed mb-4 ${imageIsPortrait && i === photoLines.slice(3).filter(Boolean).length - 1 ? "text-sm" : ""}`}>{inline(line)}</p>;
              })}
            </div>
          </div>;
        }
        return <figure key={index} className="my-10">
          <img
            src={resize ? resize(1280) : photo.src}
            srcSet={cdnSrcSet(photo.src, [640, 960, 1280]) || undefined}
            sizes="(min-width: 768px) 720px, 100vw"
            alt={photo.alt}
            width={1200}
            height={800}
            loading="lazy"
            decoding="async"
            className={alignedEditorial ? "w-full h-auto object-contain" : "w-full h-auto aspect-[3/2] object-cover rounded-lg bg-[#F5F1EB]"}
          />
          {photo.caption && <figcaption className="mt-3 text-[15px] text-pa-stone">{inline(photo.caption)}</figcaption>}
        </figure>;
      }
      if (text.startsWith('### ')) return <h3 id={headings.find(h=>h.index===index)?.id} key={index} className="scroll-mt-28 text-[#1A1A18] font-display text-xl md:text-2xl mt-10 mb-4">{inline(text.slice(4))}</h3>;
      if (text.startsWith('## ')) return <h2 id={headings.find(h=>h.index===index)?.id} key={index} className="scroll-mt-28 text-[#1A1A18] font-display text-2xl md:text-3xl mt-12 mb-5">{inline(text.slice(3))}</h2>;
      const lines = text.split('\n');
      // Note box: every line starts with "> ". A first line in bold alone is the box label.
      if (lines.every(line => /^>\s?/.test(line))) {
        const noteLines = lines.map(line => line.replace(/^>\s?/, '')).filter(Boolean);
        const label = noteLines[0]?.match(/^\*\*(.+)\*\*$/);
        return <aside key={index} className="my-8 bg-[#F5F1EB] border-l-[3px] border-pa-gold px-6 py-5">
          {label && <p className="text-xs font-semibold uppercase tracking-[0.16em] text-pa-gold-aa mb-2">{inline(label[1])}</p>}
          {noteLines.slice(label ? 1 : 0).map((line, i) => <p key={i} className="text-[15px] text-pa-earth leading-relaxed mb-0 mt-2 first:mt-0">{inline(line)}</p>)}
        </aside>;
      }
      // Highlighted line: the whole block between single asterisks, e.g. *The luxury of being together.*
      const highlight = text.match(/^\*(?!\*)([^*\n]+)\*$/);
      if (highlight) return <p key={index} className="font-display italic text-[22px] md:text-2xl leading-snug text-[#1A1A18] my-8">{inline(highlight[1])}</p>;
      if (lines.every(line => /^-\s/.test(line))) return <ul key={index} className="list-disc pl-6 space-y-3 mb-6 text-pa-earth">{lines.map((line, i) => <li key={i}>{inline(line.slice(2))}</li>)}</ul>;
      if (lines.length >= 2 && /^\|\s*:?-{3,}/.test(lines[1])) {
        const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
        return <div key={index} className="my-8 rounded-lg border border-[#E8E4DC] overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead><tr className="bg-[#F5F1EB]">{cells(lines[0]).map((cell, i) => <th key={i} scope="col" className="px-4 py-3 font-medium text-[#1A1A18] border-b border-[#E8E4DC]">{inline(cell)}</th>)}</tr></thead>
            <tbody>{lines.slice(2).map((line, i) => <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-[#FAFAF7]'}>{cells(line).map((cell, j) => <td key={j} className="px-4 py-3 text-pa-earth border-b border-[#E8E4DC] align-top">{(() => {
            const cta = tablePropertyCtas && j === cells(line).length - 1 ? cell.match(/^\[([^\]]+)\]\((\/homes\/[a-z0-9-]+)\)$/) : null;
            return cta ? <Link href={withEditorialTrip(cta[2], search)} className="btn-primary !px-4 !no-underline !text-[#FAFAF7]" aria-label={`${cta[1]} — ${cells(line)[0]}`} onClick={() => onLink?.('homes', cta[2])}>{cta[1]}</Link> : inline(cell);
          })()}</td>)}</tr>)}</tbody>
          </table>
        </div>;
      }
      const editorialHomeCta = alignedEditorial ? text.match(/^\[([^\]]+)\]\((\/homes\/[a-z0-9-]+)\)$/) : null;
      if (editorialHomeCta) return <Link key={index} href={withEditorialTrip(editorialHomeCta[2],search)} className="my-5 py-3 flex items-center justify-between border-b border-[#C7C4B9] text-sm font-medium !no-underline" onClick={()=>onLink?.('homes',editorialHomeCta[2])}>{editorialHomeCta[1]}<span aria-hidden="true">↗</span></Link>;
      return <p key={index} className="text-pa-earth leading-relaxed mb-6">{inline(text)}</p>;
    })}
  </div>;
}
