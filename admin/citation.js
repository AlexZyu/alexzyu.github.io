/* ============================================================================
 * Scholar Studio · 前后端同构引文拼接、缺项体检、导出与引文解析引擎
 * 严格对齐 #39 契约与 _plugins/citation_formatter.rb
 * 支持浏览器全局 (window.ScholarCitation) 与 Node CommonJS (module.exports)
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScholarCitation = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PUB_TYPE_GBT = {
    'journal-article': '[J]',
    'paper-conference': '[C]',
    'chapter': '[M]',
    'preprint': '[EB/OL]'
  };

  var PUB_TYPE_LABELS = {
    'journal-article': '期刊论文',
    'paper-conference': '会议论文',
    'chapter': '专著/章节',
    'preprint': '预印本'
  };

  var MISSING_FIELD_LABELS = {
    missing_doi: '缺 DOI',
    missing_vol_issue: '缺卷/期',
    missing_pages: '缺页码',
    missing_pdf: '缺 PDF',
    missing_indexing: '缺收录级别',
    missing_funding: '缺基金标注',
    missing_tldr: '缺一句话摘要',
    missing_keywords: '缺关键词',
    missing_date: '缺日期',
    missing_level: '缺奖项级别',
    missing_issuer_zh: '缺中文颁发机构',
    missing_issuer_en: '缺英文颁发机构',
    missing_title_en: '缺英文标题',
    missing_location_zh: '缺中文地点'
  };

  var ROLE_ORDINALS = [
    '第一作者', '第二作者', '第三作者', '第四作者', '第五作者',
    '第六作者', '第七作者', '第八作者', '第九作者', '第十作者'
  ];

  function str(v) {
    return v == null ? '' : String(v).trim();
  }

  function extractYear(val) {
    var s = str(val);
    var m = s.match(/(19|20)\d{2}/);
    return m ? m[0] : '';
  }

  function stripHtml(input) {
    if (input == null) return '';
    return String(input)
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  function parseEnglishName(raw) {
    var name = str(raw);
    if (!name) return { family: '', given: '' };
    if (name.indexOf(',') !== -1) {
      var idx = name.indexOf(',');
      return { family: name.slice(0, idx).trim(), given: name.slice(idx + 1).trim() };
    }
    if (/^[A-Za-z.\-\s']+$/.test(name)) {
      var parts = name.split(/\s+/).filter(Boolean);
      if (parts.length === 1) return { family: parts[0], given: '' };
      return { family: parts[parts.length - 1], given: parts.slice(0, -1).join(' ') };
    }
    return { family: name, given: '' };
  }

  function splitEnglishName(raw) {
    var parsed = parseEnglishName(str(raw).replace(/\*+$/, '').trim());
    return {
      family: parsed.family,
      givenTokens: parsed.given ? parsed.given.split(/\s+/).filter(Boolean) : []
    };
  }

  function authorNameZh(a) {
    if (typeof a !== 'object' || !a) return str(a);
    return str(a.name_zh) || str(a.name) || str(a.name_en);
  }

  function authorNameEn(a) {
    if (typeof a !== 'object' || !a) return str(a);
    return str(a.name_en) || str(a.name) || str(a.name_zh);
  }

  function decorateAuthor(text, isSelf, corresponding) {
    if (!text) return '';
    var label = corresponding ? (text + '*') : text;
    return isSelf ? ('<b>' + label + '</b>') : label;
  }

  function formatEnAuthorGbt(author) {
    var parsed = parseEnglishName(authorNameEn(author));
    if (!parsed.family) return '';
    var base = parsed.family;
    if (/^[A-Za-z.\-']+$/.test(parsed.family)) {
      var initials = parsed.given ? parsed.given.split(/[\s\-]+/).map(function (tok) {
        var clean = tok.replace(/[^A-Za-z]/g, '');
        return clean ? clean.charAt(0).toUpperCase() : '';
      }).join('') : '';
      base = initials ? (parsed.family.toUpperCase() + ' ' + initials) : parsed.family.toUpperCase();
    }
    return decorateAuthor(base, !!(author && author.is_self), !!(author && author.corresponding));
  }

  function formatZhAuthorGbt(author) {
    var base = authorNameZh(author);
    return decorateAuthor(base, !!(author && author.is_self), !!(author && author.corresponding));
  }

  function formatEnAuthorApa(author) {
    var parsed = parseEnglishName(authorNameEn(author));
    if (!parsed.family) return '';
    var base = parsed.family;
    if (/^[A-Za-z.\-']+$/.test(parsed.family)) {
      var initials = parsed.given ? parsed.given.split(/\s+/).map(function (tok) {
        if (tok.indexOf('-') !== -1) {
          return tok.split('-').map(function (sub) {
            var c = sub.replace(/[^A-Za-z]/g, '');
            return c ? (c.charAt(0).toUpperCase() + '.') : '';
          }).filter(Boolean).join('-');
        }
        var c2 = tok.replace(/[^A-Za-z]/g, '');
        return c2 ? (c2.charAt(0).toUpperCase() + '.') : '';
      }).filter(Boolean).join(' ') : '';
      base = initials ? (parsed.family + ', ' + initials) : parsed.family;
    }
    return decorateAuthor(base, !!(author && author.is_self), !!(author && author.corresponding));
  }

  function computeAuthorRole(authors) {
    if (!Array.isArray(authors) || authors.length === 0) return '';
    var idx = -1;
    for (var i = 0; i < authors.length; i++) {
      if (authors[i] && authors[i].is_self) {
        idx = i;
        break;
      }
    }
    if (idx === -1) return '';
    var self = authors[idx];
    var isCorr = !!self.corresponding;
    if (authors.length === 1) {
      return isCorr ? '独立作者兼通信作者' : '独立作者';
    }
    var base = idx < ROLE_ORDINALS.length ? ROLE_ORDINALS[idx] : ('第' + (idx + 1) + '作者');
    return isCorr ? (base + '兼通信作者') : base;
  }

  function isCorrespondingAuthor(pub) {
    if (!pub) return false;
    if (Array.isArray(pub.authors)) {
      for (var i = 0; i < pub.authors.length; i++) {
        if (pub.authors[i] && pub.authors[i].is_self) {
          return !!pub.authors[i].corresponding;
        }
      }
    }
    return !!pub.is_corresponding;
  }

  function isFirstAuthor(pub) {
    if (!pub) return false;
    if (Array.isArray(pub.authors) && pub.authors.length > 0 && pub.authors[0] && pub.authors[0].is_self) {
      return true;
    }
    var role = str(pub.author_role || computeAuthorRole(pub.authors));
    return /第一作者|独立作者|共同第一/.test(role);
  }

  function effectivePubYear(pub) {
    if (!pub) return '';
    return extractYear(pub.published_date) || extractYear(pub.date) || extractYear(pub.year);
  }

  function formatGbt7714(pub) {
    if (!pub) return '';
    if (str(pub.citation_gbt_override)) {
      return str(pub.citation_gbt_override);
    }
    var authors = Array.isArray(pub.authors) ? pub.authors : [];
    var paperLang = str(pub.paper_lang) || 'zh';
    var isEnPaper = paperLang === 'en';
    var typeTag = PUB_TYPE_GBT[str(pub.pub_type)] || '[J]';
    var year = effectivePubYear(pub);
    var vol = str(pub.volume);
    var iss = str(pub.issue);
    var pages = str(pub.pages);
    var doi = str(pub.doi).replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');

    var sliced = authors.length > 3 ? authors.slice(0, 3) : authors;
    var formatted = sliced.map(isEnPaper ? formatEnAuthorGbt : formatZhAuthorGbt).filter(Boolean);
    var authorStr = formatted.join(', ');
    if (authors.length > 3 && authorStr) {
      authorStr += isEnPaper ? ', et al.' : ', 等';
    }

    var title = isEnPaper ? (str(pub.title_en) || str(pub.title_zh)) : (str(pub.title_zh) || str(pub.title_en));
    var titleClean = title.replace(/[.。]+$/, '');
    var venue = isEnPaper ? (str(pub.venue_en) || str(pub.venue_zh)) : (str(pub.venue_zh) || str(pub.venue_en));

    var pubPart = [venue, year].filter(Boolean).join(', ');
    if (vol && iss) {
      pubPart += pubPart ? (', ' + vol + '(' + iss + ')') : (vol + '(' + iss + ')');
    } else if (vol) {
      pubPart += pubPart ? (', ' + vol) : vol;
    } else if (iss) {
      pubPart += '(' + iss + ')';
    }
    if (pages) {
      pubPart += ': ' + pages;
    }

    var out = '';
    if (authorStr) {
      out = authorStr.slice(-1) === '.' ? (authorStr + ' ') : (authorStr + '. ');
    }
    out += titleClean + typeTag;
    if (pubPart) out += '. ' + pubPart;
    if (out.slice(-1) !== '.') out += '.';
    if (isEnPaper && doi) {
      out += ' DOI:' + doi + '.';
    }
    return out;
  }

  function formatApa7(pub) {
    if (!pub) return '';
    if (str(pub.citation_apa_override)) {
      return str(pub.citation_apa_override);
    }
    var authors = Array.isArray(pub.authors) ? pub.authors : [];
    var formattedAuthors = authors.map(formatEnAuthorApa).filter(Boolean);
    var authorStr = '';
    if (formattedAuthors.length === 1) {
      authorStr = formattedAuthors[0];
    } else if (formattedAuthors.length === 2) {
      authorStr = formattedAuthors[0] + ', & ' + formattedAuthors[1];
    } else if (formattedAuthors.length > 2 && formattedAuthors.length <= 20) {
      authorStr = formattedAuthors.slice(0, -1).join(', ') + ', & ' + formattedAuthors[formattedAuthors.length - 1];
    } else if (formattedAuthors.length > 20) {
      authorStr = formattedAuthors.slice(0, 19).join(', ') + ', ... ' + formattedAuthors[formattedAuthors.length - 1];
    }

    var year = effectivePubYear(pub);
    var yearStr = year ? ('(' + year + ').') : '(n.d.).';

    var title = str(pub.title_en) || str(pub.title_zh);
    var titleWithPunct = title ? (/[.?!]$/.test(title) ? title : (title + '.')) : '';

    var venue = str(pub.venue_en) || str(pub.venue_zh);
    var vol = str(pub.volume);
    var iss = str(pub.issue);
    var pages = str(pub.pages);
    var doi = str(pub.doi).replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');

    var sourcePart = '';
    if (venue) {
      if (vol && iss) {
        sourcePart = '<i>' + venue + '</i>, <i>' + vol + '</i>(' + iss + ')';
      } else if (vol) {
        sourcePart = '<i>' + venue + '</i>, <i>' + vol + '</i>';
      } else if (iss) {
        sourcePart = '<i>' + venue + '</i>, (' + iss + ')';
      } else {
        sourcePart = '<i>' + venue + '</i>';
      }
    }
    if (pages) {
      sourcePart += sourcePart ? (', ' + pages) : pages;
    }
    if (sourcePart && sourcePart.slice(-1) !== '.') {
      sourcePart += '.';
    }

    var parts = [];
    if (authorStr) parts.push(authorStr);
    parts.push(yearStr);
    if (titleWithPunct) parts.push(titleWithPunct);
    if (sourcePart) parts.push(sourcePart);
    var out = parts.join(' ');
    if (doi) out += ' https://doi.org/' + doi;
    return out.trim();
  }

  function escapeBibtex(v) {
    return stripHtml(v)
      .replace(/\\/g, '\\textbackslash{}')
      .replace(/([&%$#_])/g, '\\$1');
  }

  function formatBibtex(pub, siteUrl) {
    if (!pub) return '';
    var typeMap = {
      'journal-article': 'article',
      'paper-conference': 'inproceedings',
      'chapter': 'incollection',
      'preprint': 'misc'
    };
    var entryType = typeMap[str(pub.pub_type)] || 'article';
    var year = effectivePubYear(pub);
    var slugClean = str(pub.slug || 'paper').replace(/[^a-zA-Z0-9]/g, '');
    var firstAuthor = Array.isArray(pub.authors) && pub.authors[0]
      ? splitEnglishName(pub.authors[0].name_en || pub.authors[0].name_zh || 'zhu').family.toLowerCase().replace(/[^a-z0-9]/g, '')
      : 'zhu';
    var key = (firstAuthor || 'zhu') + (year || '') + '_' + slugClean;

    var authorList = Array.isArray(pub.authors)
      ? pub.authors.map(function (a) {
        var parsed = splitEnglishName(a.name_en || a.name_zh || '');
        if (!parsed.family) return '';
        var given = parsed.givenTokens.join(' ');
        return given ? (parsed.family + ', ' + given) : parsed.family;
      }).filter(Boolean).join(' and ')
      : '';

    var fields = [];
    if (authorList) fields.push('  author = {' + escapeBibtex(authorList) + '}');
    var title = str(pub.title_en || pub.title_zh);
    if (title) fields.push('  title = {{' + escapeBibtex(title) + '}}');
    var venue = str(pub.venue_en || pub.venue_zh);
    if (venue) {
      if (entryType === 'article') {
        fields.push('  journal = {' + escapeBibtex(venue) + '}');
      } else if (entryType === 'inproceedings' || entryType === 'incollection') {
        fields.push('  booktitle = {' + escapeBibtex(venue) + '}');
      } else {
        fields.push('  howpublished = {' + escapeBibtex(venue) + '}');
      }
    }
    if (year) fields.push('  year = {' + year + '}');
    if (str(pub.volume)) fields.push('  volume = {' + escapeBibtex(pub.volume) + '}');
    if (str(pub.issue)) fields.push('  number = {' + escapeBibtex(pub.issue) + '}');
    if (str(pub.pages)) fields.push('  pages = {' + escapeBibtex(pub.pages) + '}');
    if (str(pub.doi)) fields.push('  doi = {' + str(pub.doi) + '}');
    var base = str(siteUrl || 'https://alexzyu.github.io').replace(/\/$/, '');
    var url = str(pub.external_url) || (pub.slug ? (base + '/en/publication/' + pub.slug + '/') : '');
    if (url) fields.push('  url = {' + url + '}');

    return '@' + entryType + '{' + key + ',\n' + fields.join(',\n') + '\n}';
  }

  function formatRis(pub, siteUrl) {
    if (!pub) return '';
    var typeMap = {
      'journal-article': 'JOUR',
      'paper-conference': 'CONF',
      'chapter': 'CHAP',
      'preprint': 'UNPB'
    };
    var lines = ['TY  - ' + (typeMap[str(pub.pub_type)] || 'JOUR')];
    if (Array.isArray(pub.authors)) {
      pub.authors.forEach(function (a) {
        var parsed = splitEnglishName(a.name_en || a.name_zh || '');
        if (parsed.family) {
          var given = parsed.givenTokens.join(' ');
          lines.push('AU  - ' + (given ? (parsed.family + ', ' + given) : parsed.family));
        }
      });
    }
    var title = stripHtml(pub.title_en || pub.title_zh || '');
    if (title) lines.push('TI  - ' + title);
    var venue = stripHtml(pub.venue_en || pub.venue_zh || '');
    if (venue) lines.push((pub.pub_type === 'paper-conference' ? 'T2  - ' : 'JO  - ') + venue);
    var year = effectivePubYear(pub);
    if (year) lines.push('PY  - ' + year);
    if (str(pub.volume)) lines.push('VL  - ' + str(pub.volume));
    if (str(pub.issue)) lines.push('IS  - ' + str(pub.issue));
    if (str(pub.pages)) {
      var pParts = str(pub.pages).split(/[-–—]/);
      lines.push('SP  - ' + pParts[0].trim());
      if (pParts[1] && pParts[1].trim()) lines.push('EP  - ' + pParts[1].trim());
    }
    if (str(pub.doi)) lines.push('DO  - ' + str(pub.doi));
    var base = str(siteUrl || 'https://alexzyu.github.io').replace(/\/$/, '');
    var url = str(pub.external_url) || (pub.slug ? (base + '/en/publication/' + pub.slug + '/') : '');
    if (url) lines.push('UR  - ' + url);
    lines.push('ER  - ');
    return lines.join('\r\n');
  }

  function formatCsl(pub, siteUrl) {
    var typeMap = {
      'journal-article': 'article-journal',
      'paper-conference': 'paper-conference',
      'chapter': 'chapter',
      'preprint': 'article'
    };
    var year = parseInt(effectivePubYear(pub), 10);
    var base = str(siteUrl || 'https://alexzyu.github.io').replace(/\/$/, '');
    var item = {
      id: str(pub.slug || 'paper'),
      type: typeMap[str(pub.pub_type)] || 'article-journal',
      title: stripHtml(pub.title_en || pub.title_zh || ''),
      author: (Array.isArray(pub.authors) ? pub.authors : []).map(function (a) {
        var parsed = splitEnglishName(a.name_en || a.name_zh || '');
        return { family: parsed.family, given: parsed.givenTokens.join(' ') };
      }).filter(function (a) { return a.family; }),
      'container-title': stripHtml(pub.venue_en || pub.venue_zh || '')
    };
    if (!isNaN(year)) item.issued = { 'date-parts': [[year]] };
    if (str(pub.volume)) item.volume = str(pub.volume);
    if (str(pub.issue)) item.issue = str(pub.issue);
    if (str(pub.pages)) item.page = str(pub.pages);
    if (str(pub.doi)) item.DOI = str(pub.doi);
    if (pub.slug) item.URL = base + '/en/publication/' + pub.slug + '/';
    return item;
  }

  function computeMissingFields(item, kind) {
    var missing = [];
    if (!item) return missing;

    if (kind === 'publication' || kind === 'publications') {
      var pubType = str(item.pub_type) || 'journal-article';
      var status = str(item.status) || 'published';
      if (pubType === 'journal-article' && !str(item.doi) && !item.doi_exempt) {
        missing.push('missing_doi');
      }
      if (pubType === 'journal-article' && status === 'published' && !str(item.volume) && !str(item.issue)) {
        missing.push('missing_vol_issue');
      }
      if (pubType === 'journal-article' && status === 'published' && !str(item.pages)) {
        missing.push('missing_pages');
      }
      if (!str(item.pdf)) {
        missing.push('missing_pdf');
      }
      if (!Array.isArray(item.indexing) || item.indexing.length === 0) {
        missing.push('missing_indexing');
      }
      if (!Array.isArray(item.funding) || item.funding.length === 0) {
        missing.push('missing_funding');
      }
      if (!str(item.tldr_zh) || !str(item.tldr_en)) {
        missing.push('missing_tldr');
      }
      var kwZh = Array.isArray(item.keywords_zh) ? item.keywords_zh.filter(Boolean) : [];
      var kwEn = Array.isArray(item.keywords_en) ? item.keywords_en.filter(Boolean) : [];
      if (kwZh.length === 0 && kwEn.length === 0) {
        missing.push('missing_keywords');
      }
    } else if (kind === 'award' || kind === 'awards') {
      if (!str(item.date)) missing.push('missing_date');
      if (!str(item.level)) missing.push('missing_level');
      if (!str(item.issuer_zh)) missing.push('missing_issuer_zh');
      if (!str(item.issuer_en)) missing.push('missing_issuer_en');
    } else if (kind === 'talk' || kind === 'talks') {
      if (!str(item.date)) missing.push('missing_date');
      if (!str(item.title_en)) missing.push('missing_title_en');
      if (!str(item.location_zh)) missing.push('missing_location_zh');
    }
    return missing;
  }

  function csvEscape(val) {
    var s = String(val == null ? '' : val);
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function buildCsv(headers, rows) {
    var lines = [headers.map(csvEscape).join(',')];
    rows.forEach(function (r) {
      lines.push(r.map(csvEscape).join(','));
    });
    return '\uFEFF' + lines.join('\r\n');
  }

  function parseCitationText(rawText) {
    var text = stripHtml(rawText).replace(/^\[?\d+\]?\.?\s*/, '').trim();
    var res = {
      paper_lang: /[\u4e00-\u9fa5]/.test(text) ? 'zh' : 'en',
      pub_type: 'journal-article',
      date: '',
      published_date: '',
      title_zh: '',
      title_en: '',
      venue_zh: '',
      venue_en: '',
      volume: '',
      issue: '',
      pages: '',
      doi: '',
      authors: []
    };

    // Extract DOI
    var doiMatch = text.match(/(?:https?:\/\/(?:dx\.)?doi\.org\/|doi\s*[:：]\s*)(10\.\d{4,9}\/[^\s,;]+)/i);
    if (doiMatch) {
      res.doi = doiMatch[1].replace(/[.\s]+$/, '');
      text = text.replace(doiMatch[0], '').trim();
    }

    // Type tag from GB/T 7714
    var gbtType = text.match(/\[(J|C|M|EB\/OL|D|N)\]/i);
    if (gbtType) {
      var code = gbtType[1].toUpperCase();
      if (code === 'C') res.pub_type = 'paper-conference';
      else if (code === 'M') res.pub_type = 'chapter';
      else if (code === 'EB/OL') res.pub_type = 'preprint';
      else res.pub_type = 'journal-article';

      // GB/T 7714 structure: Authors. Title[J]. Venue, Year, Vol(Iss): Pages.
      var beforeType = text.slice(0, gbtType.index).trim();
      var afterType = text.slice(gbtType.index + gbtType[0].length).replace(/^[.。\s]+/, '').trim();

      var dotIdx = beforeType.search(/[.。]\s*/);
      var authorsStr = '';
      var titleStr = beforeType;
      if (dotIdx !== -1) {
        authorsStr = beforeType.slice(0, dotIdx).trim();
        titleStr = beforeType.slice(dotIdx + 1).trim();
      }
      if (res.paper_lang === 'zh') res.title_zh = titleStr;
      else res.title_en = titleStr;

      if (authorsStr) {
        res.authors = authorsStr.split(/[,，、;；]+/).map(function (a) {
          var clean = a.trim();
          if (!clean || /^等$|^et al\.?$/i.test(clean)) return null;
          var corr = /\*$/.test(clean);
          clean = clean.replace(/\*+$/, '').trim();
          var isSelf = /朱禹|zhu[\s,]+y/i.test(clean);
          return {
            name_zh: /[\u4e00-\u9fa5]/.test(clean) ? clean : (isSelf ? '朱禹' : ''),
            name_en: /[\u4e00-\u9fa5]/.test(clean) ? (isSelf ? 'Yu Zhu' : '') : clean,
            is_self: isSelf,
            corresponding: corr,
            orcid: isSelf ? '0000-0002-2548-828X' : ''
          };
        }).filter(Boolean);
      }

      // Parse afterType: Venue, 2025, 44(1): 93-102. or Venue, 2026(11): 19-25.
      var ym = afterType.match(/[,，]\s*((?:19|20)\d{2})\s*(?:[,，]\s*(\d+)?\s*(?:\(([^)]+)\))?|\(([^)]+)\))?\s*(?:[:：]\s*([0-9A-Za-z\-–]+))?/);
      if (ym) {
        var venuePart = afterType.slice(0, ym.index).trim();
        if (res.paper_lang === 'zh') res.venue_zh = venuePart;
        else res.venue_en = venuePart;
        res.date = ym[1] + '-01-01';
        res.published_date = ym[1];
        if (ym[2]) res.volume = ym[2];
        if (ym[3] || ym[4]) res.issue = ym[3] || ym[4];
        if (ym[5]) res.pages = ym[5].replace(/\.$/, '');
      } else {
        var y2 = afterType.match(/(19|20)\d{2}/);
        if (y2) {
          res.date = y2[0] + '-01-01';
          res.published_date = y2[0];
        }
        var vClean = afterType.replace(/[.,，。\s]+$/, '');
        if (res.paper_lang === 'zh') res.venue_zh = vClean;
        else res.venue_en = vClean;
      }
      return res;
    }

    // APA 7 structure: Authors (YYYY). Title. Venue, Vol(Iss), Pages.
    var apaYear = text.match(/\((\d{4})[a-z]?\)\.\s*/);
    if (apaYear) {
      var aPart = text.slice(0, apaYear.index).trim();
      var rest = text.slice(apaYear.index + apaYear[0].length).trim();
      res.date = apaYear[1] + '-01-01';
      res.published_date = apaYear[1];
      res.paper_lang = /[\u4e00-\u9fa5]/.test(rest) ? 'zh' : 'en';

      // Parse APA authors: Surname, F. M., & Surname2, G.
      var normAuthors = aPart.replace(/\s*&\s*/g, ', ').replace(/\.\s*,/g, '.;');
      res.authors = normAuthors.split(';').map(function (a) {
        var clean = a.replace(/^,\s*/, '').trim();
        if (!clean || clean === '...') return null;
        var corr = /\*$/.test(clean);
        clean = clean.replace(/\*+$/, '').trim();
        var isSelf = /zhu,\s*y|朱禹/i.test(clean);
        return {
          name_zh: isSelf ? '朱禹' : (/[\u4e00-\u9fa5]/.test(clean) ? clean : ''),
          name_en: isSelf ? 'Yu Zhu' : (/[\u4e00-\u9fa5]/.test(clean) ? '' : clean),
          is_self: isSelf,
          corresponding: corr,
          orcid: isSelf ? '0000-0002-2548-828X' : ''
        };
      }).filter(Boolean);

      var sentEnd = rest.search(/[.?!]\s+/);
      if (sentEnd !== -1) {
        var t = rest.slice(0, sentEnd + (rest[sentEnd] === '.' ? 0 : 1)).trim();
        var tail = rest.slice(sentEnd + 1).trim();
        if (res.paper_lang === 'zh') res.title_zh = t;
        else res.title_en = t;

        var tailMatch = tail.match(/^([^,]+)(?:,\s*(\d+)?\s*(?:\(([^)]+)\))?)?(?:,\s*([0-9A-Za-z\-–]+))?/);
        if (tailMatch) {
          var vName = tailMatch[1].replace(/\.$/, '').trim();
          if (res.paper_lang === 'zh') res.venue_zh = vName;
          else res.venue_en = vName;
          if (tailMatch[2]) res.volume = tailMatch[2];
          if (tailMatch[3]) res.issue = tailMatch[3];
          if (tailMatch[4]) res.pages = tailMatch[4].replace(/\.$/, '');
        }
      } else {
        res.title_en = rest;
      }
      return res;
    }

    // Fallback: extract year & fill title
    var fy = extractYear(text);
    if (fy) {
      res.date = fy + '-01-01';
      res.published_date = fy;
    }
    if (res.paper_lang === 'zh') res.title_zh = text;
    else res.title_en = text;
    return res;
  }

  function normalizeCrossrefWork(work) {
    if (!work) return null;
    var typeMap = {
      'journal-article': 'journal-article',
      'proceedings-article': 'paper-conference',
      'book-chapter': 'chapter',
      'posted-content': 'preprint'
    };
    var dp = (work.published && work.published['date-parts'] && work.published['date-parts'][0])
      || (work['published-print'] && work['published-print']['date-parts'] && work['published-print']['date-parts'][0])
      || (work['published-online'] && work['published-online']['date-parts'] && work['published-online']['date-parts'][0])
      || (work.issued && work.issued['date-parts'] && work.issued['date-parts'][0])
      || [];
    var dateStr = '';
    var pubDateStr = '';
    if (dp[0]) {
      var mm = dp[1] ? String(dp[1]).padStart(2, '0') : '01';
      var dd = dp[2] ? String(dp[2]).padStart(2, '0') : '01';
      dateStr = dp[0] + '-' + mm + '-' + dd;
      if (dp[1] && dp[2]) pubDateStr = dateStr;
      else if (dp[1]) pubDateStr = dp[0] + '-' + mm;
      else pubDateStr = String(dp[0]);
    }
    var title = Array.isArray(work.title) ? stripHtml(work.title[0] || '') : stripHtml(work.title || '');
    var venue = Array.isArray(work['container-title']) ? stripHtml(work['container-title'][0] || '') : stripHtml(work['container-title'] || '');
    var isZh = /[\u4e00-\u9fa5]/.test(title);
    var authors = (Array.isArray(work.author) ? work.author : []).map(function (a) {
      var fullEn = [a.given, a.family].filter(Boolean).join(' ').trim();
      var orcidClean = str(a.ORCID).replace(/^https?:\/\/orcid\.org\//i, '');
      var isSelf = orcidClean === '0000-0002-2548-828X' || /^yu\s+zhu$|^zhu,?\s*yu$/i.test(fullEn);
      return {
        name_zh: isSelf ? '朱禹' : (/[\u4e00-\u9fa5]/.test(fullEn) ? fullEn : ''),
        name_en: isSelf ? 'Yu Zhu' : fullEn,
        is_self: isSelf,
        corresponding: false,
        orcid: orcidClean || (isSelf ? '0000-0002-2548-828X' : '')
      };
    });
    return {
      pub_type: typeMap[work.type] || 'journal-article',
      paper_lang: isZh ? 'zh' : 'en',
      date: dateStr,
      published_date: pubDateStr,
      title_zh: isZh ? title : '',
      title_en: isZh ? '' : title,
      venue_zh: isZh ? venue : '',
      venue_en: isZh ? '' : venue,
      volume: str(work.volume),
      issue: str(work.issue),
      pages: str(work.page || work['article-number']),
      doi: str(work.DOI),
      external_url: str(work.URL),
      authors: authors
    };
  }

  function normalizeOpenAlexWork(work) {
    if (!work) return null;
    var typeMap = {
      'article': 'journal-article',
      'journal-article': 'journal-article',
      'proceedings-article': 'paper-conference',
      'book-chapter': 'chapter',
      'preprint': 'preprint'
    };
    var title = stripHtml(work.display_name || work.title || '');
    var venue = stripHtml((work.primary_location && work.primary_location.source && work.primary_location.source.display_name) || '');
    var isZh = /[\u4e00-\u9fa5]/.test(title);
    var bib = work.biblio || {};
    var pages = '';
    if (bib.first_page && bib.last_page && bib.first_page !== bib.last_page) {
      pages = bib.first_page + '-' + bib.last_page;
    } else if (bib.first_page) {
      pages = String(bib.first_page);
    }
    var authors = (Array.isArray(work.authorships) ? work.authorships : []).map(function (au) {
      var name = str(au.raw_author_name || (au.author && au.author.display_name) || '');
      var orcidClean = str(au.author && au.author.orcid).replace(/^https?:\/\/orcid\.org\//i, '');
      var isSelf = orcidClean === '0000-0002-2548-828X' || /^yu\s+zhu$|^zhu,?\s*yu$/i.test(name);
      return {
        name_zh: isSelf ? '朱禹' : (/[\u4e00-\u9fa5]/.test(name) ? name : ''),
        name_en: isSelf ? 'Yu Zhu' : name,
        is_self: isSelf,
        corresponding: !!au.is_corresponding,
        orcid: orcidClean || (isSelf ? '0000-0002-2548-828X' : '')
      };
    });
    return {
      pub_type: typeMap[work.type] || 'journal-article',
      paper_lang: isZh ? 'zh' : 'en',
      date: str(work.publication_date || (work.publication_year ? work.publication_year + '-01-01' : '')),
      published_date: str(work.publication_date || (work.publication_year ? String(work.publication_year) : '')),
      title_zh: isZh ? title : '',
      title_en: isZh ? '' : title,
      venue_zh: isZh ? venue : '',
      venue_en: isZh ? '' : venue,
      volume: str(bib.volume),
      issue: str(bib.issue),
      pages: pages,
      doi: str(work.doi).replace(/^https?:\/\/doi\.org\//i, ''),
      external_url: str(work.primary_location && work.primary_location.landing_page_url),
      authors: authors
    };
  }

  return {
    PUB_TYPE_LABELS: PUB_TYPE_LABELS,
    MISSING_FIELD_LABELS: MISSING_FIELD_LABELS,
    extractYear: extractYear,
    stripHtml: stripHtml,
    splitEnglishName: splitEnglishName,
    computeAuthorRole: computeAuthorRole,
    isFirstAuthor: isFirstAuthor,
    isCorrespondingAuthor: isCorrespondingAuthor,
    formatGbt7714: formatGbt7714,
    formatApa7: formatApa7,
    formatBibtex: formatBibtex,
    formatRis: formatRis,
    formatCsl: formatCsl,
    computeMissingFields: computeMissingFields,
    csvEscape: csvEscape,
    buildCsv: buildCsv,
    parseCitationText: parseCitationText,
    normalizeCrossrefWork: normalizeCrossrefWork,
    normalizeOpenAlexWork: normalizeOpenAlexWork
  };
}));
