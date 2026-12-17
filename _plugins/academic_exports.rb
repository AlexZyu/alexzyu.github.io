# frozen_string_literal: true

require "json"
require "date"
require "time"
require "uri"

module ZhuyuExports
  class GeneratedStaticFile < Jekyll::StaticFile
    def initialize(site, base, dir, name, content)
      super(site, base, dir, name)
      @raw_content = content
    end

    def write(dest)
      dest_path = destination(dest)
      FileUtils.mkdir_p(File.dirname(dest_path))
      File.open(dest_path, "wb") { |f| f.write(@raw_content) }
      true
    end
  end

  MONTH_MAP = {
    "january" => 1, "february" => 2, "march" => 3, "april" => 4,
    "may" => 5, "june" => 6, "july" => 7, "august" => 8,
    "september" => 9, "october" => 10, "november" => 11, "december" => 12,
    "jan" => 1, "feb" => 2, "mar" => 3, "apr" => 4,
    "jun" => 6, "jul" => 7, "aug" => 8, "sep" => 9, "sept" => 9,
    "oct" => 10, "nov" => 11, "dec" => 12
  }.freeze

  class AcademicExportsGenerator < Jekyll::Generator
    safe false
    priority :low

    def generate(site)
      base_url = "#{site.config['url']}#{site.config['baseurl']}".sub(%r{/+\z}, "")

      publications = collect_publications(site, base_url)
      awards = collect_awards(site)
      talks = collect_talks(site)

      bib_content = publications.map { |p| p["bibtex"] }.reject(&:empty?).join("\n\n") + "\n"
      ris_content = publications.map { |p| p["ris"] }.reject(&:empty?).join("\n\n") + "\n"
      csl_content = JSON.pretty_generate(publications.map { |p| p["csl"] }) + "\n"

      exports_payload = {
        "generated_at" => Time.now.utc.iso8601,
        "author" => build_author_info(site, base_url),
        "publications" => publications.map { |p| p.reject { |k, _| k.start_with?("_") } },
        "awards" => awards,
        "talks" => talks
      }
      exports_json = JSON.pretty_generate(exports_payload) + "\n"

      llms_txt = build_llms_txt(site, base_url, publications)
      llms_full_txt = build_llms_full_txt(site, base_url, publications, awards, talks)

      add_generated_page(site, "exports", "publications.bib", bib_content)
      add_generated_page(site, "exports", "publications.ris", ris_content)
      add_generated_page(site, "exports", "publications.csl.json", csl_content)
      add_generated_page(site, "", "llms.txt", llms_txt)
      add_generated_page(site, "", "llms-full.txt", llms_full_txt)
      add_generated_page(site, "admin/data", "exports.json", exports_json)
    end

    private

    def add_generated_page(site, dir, name, content)
      site.static_files.reject! { |f| f.relative_path == "/#{[dir, name].reject(&:empty?).join('/')}" }
      site.static_files << GeneratedStaticFile.new(site, site.source, dir, name, content)
    end

    def strip_html(str)
      return "" if str.nil?
      str.to_s.gsub(/<[^>]+>/, "").gsub(/\s+/, " ").strip
    end

    def strip_markdown_links(str)
      return "" if str.nil?
      str.to_s.gsub(/\[([^\]]+)\]\(([^)]+)\)/, '\1').strip
    end

    def normalize_date_str(val)
      return "" if val.nil?
      if val.respond_to?(:strftime)
        val.strftime("%Y-%m-%d")
      else
        s = val.to_s.strip
        if (m = s.match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/))
          format("%04d-%02d-%02d", m[1].to_i, m[2].to_i, m[3].to_i)
        else
          s
        end
      end
    end

    def split_pages(pages_str)
      return [nil, nil] if pages_str.nil? || pages_str.to_s.strip.empty?
      parts = pages_str.to_s.strip.split(/[-–—]+/, 2).map(&:strip)
      [parts[0], parts[1]]
    end

    def encode_url_path(path)
      return "" if path.nil? || path.to_s.strip.empty?
      raw = path.to_s.strip
      return raw if raw.start_with?("http://", "https://")
      norm = raw.start_with?("/") ? raw : "/#{raw}"
      norm.split("/", -1).map { |seg| URI.encode_www_form_component(seg).gsub("+", "%20") }.join("/")
    end

    def build_author_info(site, base_url)
      a_zh = site.config["author"] || {}
      a_en = site.config["author_en"] || {}
      emp_en = [a_en["employer"], a_en["employer_line_2"], a_en["employer_line_3"], a_en["employer_line_4"]]
        .compact.map(&:to_s).map(&:strip).reject(&:empty?).join(" ")
      {
        "name_zh" => a_zh["name"].to_s,
        "name_en" => a_en["name"].to_s,
        "bio_zh" => a_zh["bio"].to_s,
        "bio_en" => a_en["bio"].to_s,
        "affiliation_zh" => a_zh["employer"].to_s,
        "affiliation_en" => emp_en,
        "email" => a_zh["email"].to_s,
        "orcid" => a_zh["orcid"].to_s,
        "googlescholar" => a_zh["googlescholar"].to_s,
        "researchgate" => a_zh["researchgate"].to_s,
        "url" => base_url
      }
    end

    def collect_publications(site, base_url)
      col = site.collections["publications"]
      return [] unless col

      grouped = {}
      col.docs.each do |doc|
        lang = doc.data["lang"].to_s
        slug = doc.data["slug_key"].to_s
        if slug.empty?
          slug = File.basename(doc.path, File.extname(doc.path))
          lang = "zh" if lang.empty?
        end
        grouped[slug] ||= {}
        grouped[slug][lang] = doc
      end

      used_keys = {}
      items = grouped.map do |slug, pair|
        zh = pair["zh"]
        en = pair["en"]
        primary = zh || en

        date_str = normalize_date_str(primary.data["date"])
        year = date_str =~ /\A(\d{4})/ ? Regexp.last_match(1).to_i : nil
        pub_type = (primary.data["pub_type"] || "journal-article").to_s
        paper_lang = (primary.data["paper_lang"] || "").to_s
        if paper_lang.empty?
          t_sample = (zh ? zh.data["title"] : primary.data["title"]).to_s
          paper_lang = t_sample =~ /[\u4e00-\u9fff]/ ? "zh" : "en"
        end

        title_zh = (zh ? zh.data["title"] : primary.data["title"]).to_s.strip
        title_en = (en ? en.data["title"] : (primary.data["title_en"] || title_zh)).to_s.strip
        venue_zh = (zh ? zh.data["venue"] : primary.data["venue"]).to_s.strip
        venue_en = (en ? en.data["venue"] : (primary.data["venue_en"] || venue_zh)).to_s.strip

        volume = primary.data["volume"].to_s.strip
        issue = primary.data["issue"].to_s.strip
        pages = primary.data["pages"].to_s.strip
        doi = primary.data["doi"].to_s.strip.sub(%r{\Ahttps?://(?:dx\.)?doi\.org/}i, "")
        pdf = primary.data["pdf"].to_s.strip
        external_url = primary.data["external_url"].to_s.strip

        indexing = Array(primary.data["indexing"]).map(&:to_s).reject(&:empty?)
        author_role = primary.data["author_role"].to_s.strip
        is_corresponding = !!primary.data["is_corresponding"]
        funding = Array(primary.data["funding"]).map(&:to_s).reject(&:empty?)
        authors = normalize_authors(primary.data["authors"])

        citation_gbt = (zh ? zh.data["citation"] : primary.data["citation"]).to_s.strip
        citation_apa = (en ? en.data["citation"] : (primary.data["citation_en"] || citation_gbt)).to_s.strip

        url_zh = zh ? "#{base_url}#{zh.url}" : "#{base_url}/publication/#{slug}"
        url_en = en ? "#{base_url}#{en.url}" : "#{base_url}/en/publication/#{slug}/"

        tldr_zh = (zh ? zh.data["tldr"] : "").to_s.strip
        tldr_en = (en ? en.data["tldr"] : "").to_s.strip

        bib_key = unique_bibtex_key(slug, year, used_keys)
        entry = {
          "slug" => slug,
          "date" => date_str,
          "year" => year,
          "pub_type" => pub_type,
          "paper_lang" => paper_lang,
          "title_zh" => title_zh,
          "title_en" => title_en,
          "venue_zh" => venue_zh,
          "venue_en" => venue_en,
          "volume" => volume,
          "issue" => issue,
          "pages" => pages,
          "doi" => doi,
          "pdf" => pdf,
          "external_url" => external_url,
          "url_zh" => url_zh,
          "url_en" => url_en,
          "indexing" => indexing,
          "author_role" => author_role,
          "is_corresponding" => is_corresponding,
          "funding" => funding,
          "authors" => authors,
          "citation_gbt" => citation_gbt,
          "citation_apa" => citation_apa,
          "_tldr_zh" => tldr_zh,
          "_tldr_en" => tldr_en
        }

        entry["bibtex"] = build_bibtex(entry, bib_key)
        entry["ris"] = build_ris(entry)
        entry["csl"] = build_csl(entry)
        entry
      end

      items.sort_by { |p| [p["date"].to_s, p["slug"].to_s] }.reverse.map do |p|
        p.reject { |k, _| k.start_with?("_") }.merge("_tldr_zh" => p["_tldr_zh"], "_tldr_en" => p["_tldr_en"])
      end
    end

    def normalize_authors(raw)
      return [] unless raw.is_a?(Array)
      raw.map do |a|
        if a.is_a?(Hash)
          {
            "name" => a["name"].to_s.strip,
            "name_en" => a["name_en"].to_s.strip,
            "is_self" => !!a["is_self"],
            "corresponding" => !!a["corresponding"],
            "orcid" => a["orcid"].to_s.strip
          }
        else
          {
            "name" => a.to_s.strip,
            "name_en" => "",
            "is_self" => false,
            "corresponding" => false,
            "orcid" => ""
          }
        end
      end
    end

    def unique_bibtex_key(slug, year, used)
      y = year ? year.to_s : "nd"
      base = if (m = slug.match(/\A\d{4}-(\d{2})-(\d{2})\z/))
               "zhu#{y}_#{m[1]}#{m[2]}"
             else
               clean = slug.gsub(/[^a-zA-Z0-9]+/, "")
               "zhu#{y}_#{clean}"
             end
      key = base
      n = 2
      while used[key]
        key = "#{base}_#{n}"
        n += 1
      end
      used[key] = true
      key
    end

    def escape_bibtex(str)
      s = strip_html(str)
      s = s.gsub("\\", "\\textbackslash{}")
      s = s.gsub("&", '\\&')
      s = s.gsub("%", '\\%')
      s = s.gsub("$", '\\$')
      s = s.gsub("#", '\\#')
      s = s.gsub("_", '\\_')
      s = s.gsub("~", '\\textasciitilde{}')
      s = s.gsub("^", '\\textasciicircum{}')
      s
    end

    def format_person_family_given(author_hash, prefer_en: true)
      name = prefer_en ? author_hash["name_en"] : author_hash["name"]
      name = author_hash["name"] if name.nil? || name.empty?
      name = author_hash["name_en"] if name.nil? || name.empty?
      name = name.to_s.strip
      return "" if name.empty?
      return name if name.include?(",")
      if name =~ /\A[A-Za-z.\-\s']+\z/
        parts = name.split(/\s+/)
        return name if parts.length == 1
        "#{parts.last}, #{parts[0..-2].join(' ')}"
      else
        name
      end
    end

    def split_csl_name(author_hash, prefer_en: true)
      name = prefer_en ? author_hash["name_en"] : author_hash["name"]
      name = author_hash["name"] if name.nil? || name.empty?
      name = author_hash["name_en"] if name.nil? || name.empty?
      name = name.to_s.strip
      return { "literal" => "Zhu, Yu" } if name.empty?

      if name.include?(",")
        fam, giv = name.split(",", 2).map(&:strip)
        { "family" => fam, "given" => giv }
      elsif name =~ /\A[A-Za-z.\-\s']+\z/
        parts = name.split(/\s+/)
        if parts.length >= 2
          { "family" => parts.last, "given" => parts[0..-2].join(" ") }
        else
          { "literal" => name }
        end
      else
        { "literal" => name }
      end
    end

    def build_bibtex(entry, bib_key)
      bib_type = case entry["pub_type"]
                 when "journal-article" then "article"
                 when "paper-conference" then "inproceedings"
                 when "chapter" then "incollection"
                 else "misc"
                 end

      prefer_en = entry["paper_lang"] == "en" || !entry["title_en"].empty?
      title_raw = entry["paper_lang"] == "en" ? entry["title_en"] : (entry["title_en"].empty? ? entry["title_zh"] : entry["title_en"])
      title_raw = entry["title_zh"] if title_raw.empty?

      venue_raw = entry["paper_lang"] == "en" ? entry["venue_en"] : (entry["venue_en"].empty? ? entry["venue_zh"] : entry["venue_en"])
      venue_raw = entry["venue_zh"] if venue_raw.empty?

      author_list = entry["authors"].map { |a| format_person_family_given(a, prefer_en: true) }.reject(&:empty?)
      author_str = author_list.empty? ? "Zhu, Yu" : author_list.join(" and ")

      fields = []
      fields << ["author", escape_bibtex(author_str)]
      fields << ["title", "{#{escape_bibtex(title_raw)}}"]

      unless venue_raw.empty?
        case bib_type
        when "article"
          fields << ["journal", escape_bibtex(venue_raw)]
        when "inproceedings", "incollection"
          fields << ["booktitle", escape_bibtex(venue_raw)]
        else
          fields << ["howpublished", escape_bibtex(venue_raw)]
        end
      end

      fields << ["year", entry["year"].to_s] if entry["year"]
      fields << ["volume", escape_bibtex(entry["volume"])] unless entry["volume"].empty?
      fields << ["number", escape_bibtex(entry["issue"])] unless entry["issue"].empty?
      unless entry["pages"].empty?
        bib_pages = entry["pages"].gsub(/\s*[-–—]+\s*/, "--")
        fields << ["pages", escape_bibtex(bib_pages)]
      end
      fields << ["doi", entry["doi"]] unless entry["doi"].empty?
      target_url = entry["paper_lang"] == "en" ? entry["url_en"] : entry["url_zh"]
      fields << ["url", target_url] unless target_url.empty?
      fields << ["language", entry["paper_lang"] == "zh" ? "chinese" : "english"]

      lines = ["@#{bib_type}{#{bib_key},"]
      fields.each_with_index do |(k, v), idx|
        comma = idx < fields.length - 1 ? "," : ""
        lines << "  #{k} = {#{v}}#{comma}"
      end
      lines << "}"
      lines.join("\n")
    end

    def build_ris(entry)
      ty = case entry["pub_type"]
           when "journal-article" then "JOUR"
           when "paper-conference" then "CONF"
           when "chapter" then "CHAP"
           when "preprint" then "UNPB"
           else "GEN"
           end

      title_raw = entry["paper_lang"] == "en" ? entry["title_en"] : (entry["title_zh"].empty? ? entry["title_en"] : entry["title_zh"])
      venue_raw = entry["paper_lang"] == "en" ? entry["venue_en"] : (entry["venue_zh"].empty? ? entry["venue_en"] : entry["venue_zh"])

      lines = ["TY  - #{ty}"]
      author_list = entry["authors"].map { |a| format_person_family_given(a, prefer_en: entry["paper_lang"] == "en") }.reject(&:empty?)
      author_list = ["Zhu, Yu"] if author_list.empty?
      author_list.each { |au| lines << "AU  - #{strip_html(au)}" }

      lines << "TI  - #{strip_html(title_raw)}" unless title_raw.empty?
      lines << "T2  - #{strip_html(venue_raw)}" unless venue_raw.empty?
      lines << "PY  - #{entry['year']}" if entry["year"]
      lines << "DA  - #{entry['date'].tr('-', '/')}" unless entry["date"].empty?
      lines << "VL  - #{entry['volume']}" unless entry["volume"].empty?
      lines << "IS  - #{entry['issue']}" unless entry["issue"].empty?
      sp, ep = split_pages(entry["pages"])
      lines << "SP  - #{sp}" if sp && !sp.empty?
      lines << "EP  - #{ep}" if ep && !ep.empty?
      lines << "DO  - #{entry['doi']}" unless entry["doi"].empty?
      target_url = entry["paper_lang"] == "en" ? entry["url_en"] : entry["url_zh"]
      lines << "UR  - #{target_url}" unless target_url.empty?
      lines << "LA  - #{entry['paper_lang']}" unless entry["paper_lang"].empty?
      lines << "ER  - "
      lines.join("\n")
    end

    def build_csl(entry)
      csl_type = case entry["pub_type"]
                 when "journal-article" then "article-journal"
                 when "paper-conference" then "paper-conference"
                 when "chapter" then "chapter"
                 else "article"
                 end

      title_raw = entry["paper_lang"] == "en" ? entry["title_en"] : (entry["title_en"].empty? ? entry["title_zh"] : entry["title_en"])
      venue_raw = entry["paper_lang"] == "en" ? entry["venue_en"] : (entry["venue_en"].empty? ? entry["venue_zh"] : entry["venue_en"])

      date_parts = if (m = entry["date"].match(/\A(\d{4})-(\d{2})-(\d{2})\z/))
                     [[m[1].to_i, m[2].to_i, m[3].to_i]]
                   elsif entry["year"]
                     [[entry["year"]]]
                   else
                     []
                   end

      csl_authors = entry["authors"].map { |a| split_csl_name(a, prefer_en: true) }
      csl_authors = [{ "family" => "Zhu", "given" => "Yu" }] if csl_authors.empty?

      obj = {
        "id" => entry["slug"],
        "type" => csl_type,
        "title" => strip_html(title_raw),
        "author" => csl_authors
      }
      obj["container-title"] = strip_html(venue_raw) unless venue_raw.empty?
      obj["issued"] = { "date-parts" => date_parts } unless date_parts.empty?
      obj["volume"] = entry["volume"] unless entry["volume"].empty?
      obj["issue"] = entry["issue"] unless entry["issue"].empty?
      obj["page"] = entry["pages"] unless entry["pages"].empty?
      obj["DOI"] = entry["doi"] unless entry["doi"].empty?
      target_url = entry["paper_lang"] == "en" ? entry["url_en"] : entry["url_zh"]
      obj["URL"] = target_url unless target_url.empty?
      obj["language"] = entry["paper_lang"] == "zh" ? "zh-CN" : "en"
      obj
    end

    def collect_awards(site)
      col = site.collections["portfolio"]
      return [] unless col

      grouped = {}
      col.docs.each do |doc|
        lang = doc.data["lang"].to_s
        slug = doc.data["slug_key"].to_s
        if slug.empty?
          slug = File.basename(doc.path, File.extname(doc.path))
          lang = "zh" if lang.empty?
        end
        grouped[slug] ||= {}
        grouped[slug][lang] = doc
      end

      items = grouped.map do |slug, pair|
        zh = pair["zh"]
        en = pair["en"]
        primary = zh || en
        order = primary.data["order"]
        if order.nil? || order.to_s.empty?
          order = (m = slug.match(/(\d+)/)) ? m[1].to_i : 0
        else
          order = order.to_i
        end

        {
          "slug" => slug,
          "award_date" => normalize_date_str(primary.data["award_date"]),
          "award_level" => primary.data["award_level"].to_s.strip,
          "order" => order,
          "title_zh" => (zh ? zh.data["title"] : primary.data["title"]).to_s.strip,
          "title_en" => (en ? en.data["title"] : (primary.data["title_en"] || primary.data["title"])).to_s.strip,
          "issuer_zh" => (zh ? zh.data["issuer"] : primary.data["issuer"]).to_s.strip,
          "issuer_en" => (en ? en.data["issuer"] : "").to_s.strip,
          "excerpt_zh" => strip_html(zh ? zh.data["excerpt"] : primary.data["excerpt"]),
          "excerpt_en" => strip_html(en ? en.data["excerpt"] : (primary.data["excerpt_en"] || ""))
        }
      end

      items.sort_by { |a| [a["order"].to_i, a["slug"].to_s] }
    end

    def collect_talks(site)
      zh_page = site.pages.find { |p| p.data["translation_key"] == "page-talks" && p.data["lang"] == "zh" }
      en_page = site.pages.find { |p| p.data["translation_key"] == "page-talks" && p.data["lang"] == "en" }
      return [] unless zh_page || en_page

      zh_entries = zh_page ? parse_talks_markdown(zh_page.content.to_s) : []
      en_entries = en_page ? parse_talks_markdown(en_page.content.to_s) : []

      categories = %w[talk teaching conference]
      result = []
      categories.each do |cat|
        z_list = zh_entries.select { |e| e[:category] == cat }
        e_list = en_entries.select { |e| e[:category] == cat }
        count = [z_list.length, e_list.length].max
        (0...count).each do |i|
          ze = z_list[i]
          ee = e_list[i]
          date = (ze && !ze[:date].empty?) ? ze[:date] : (ee ? ee[:date] : "")
          result << {
            "date" => date,
            "title_zh" => ze ? ze[:title] : "",
            "title_en" => ee ? ee[:title] : "",
            "meta_zh" => ze ? ze[:meta] : "",
            "meta_en" => ee ? ee[:meta] : "",
            "category" => cat
          }
        end
      end
      result
    end

    def parse_talks_markdown(md)
      entries = []
      current_cat = "talk"
      current = nil

      flush = lambda do
        if current
          meta_text = current[:lines].map(&:strip).reject(&:empty?).join(" | ")
          date = extract_talk_date(current[:title], meta_text)
          entries << {
            category: current[:category],
            title: strip_markdown_links(current[:title]),
            meta: strip_markdown_links(meta_text),
            date: date
          }
          current = nil
        end
      end

      md.each_line do |raw_line|
        line = raw_line.strip
        next if line == "---"

        if (m = line.match(/\A(\#{1,3})\s+(.+)\z/))
          hashes = m[1]
          heading = m[2].strip

          if heading =~ /\A(报告|学术报告|Academic Talks|Talks)\z/i
            flush.call
            current_cat = "talk"
            next
          elsif heading =~ /\A(辅助教学|Teaching Assistance)\z/i
            flush.call
            current_cat = "teaching"
            next
          elsif heading =~ /\A(参加会议|Conferences Attended)\z/i
            flush.call
            current_cat = "conference"
            next
          end

          # Entry heading (## or ###)
          if hashes.length >= 2
            flush.call
            current = { category: current_cat, title: heading, lines: [] }
            next
          end
        end

        next unless current
        next if line.empty?
        cleaned = line.sub(/\A[-*]\s+/, "")
        current[:lines] << cleaned
      end

      flush.call
      entries
    end

    def extract_talk_date(title, meta)
      text = "#{meta} #{title}"
      if (m = text.match(/(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/))
        return format("%04d-%02d-%02d", m[1].to_i, m[2].to_i, m[3].to_i)
      end
      if (m = text.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\s+(\d{1,2})(?:-\d{1,2})?,\s*(\d{4})\b/i))
        mon = MONTH_MAP[m[1].downcase]
        return format("%04d-%02d-%02d", m[3].to_i, mon, m[2].to_i) if mon
      end
      if (m = text.match(/(20\d{2})\s*年?\s*(秋|春)/))
        return "#{m[1]}-#{m[2] == '春' ? '03' : '09'}"
      end
      if (m = text.match(/\b(Spring|Fall)\s+(20\d{2})\b/i))
        return "#{m[2]}-#{m[1].downcase == 'spring' ? '03' : '09'}"
      end
      if (m = text.match(/\b(20\d{2})\b/))
        return m[1]
      end
      ""
    end

    def build_llms_txt(site, base_url, publications)
      author = build_author_info(site, base_url)
      lines = []
      lines << "# #{author['name_zh']} / #{author['name_en']}"
      lines << ""
      lines << "> #{author['bio_zh']}（#{author['affiliation_zh']}） | #{author['bio_en']}, #{author['affiliation_en']}."
      lines << "> ORCID: #{author['orcid']} | Google Scholar: #{author['googlescholar']} | ResearchGate: #{author['researchgate']} | Email: #{author['email']}"
      lines << ""
      lines << "## Core Pages"
      lines << "- [Home (中文首页)](#{base_url}/)"
      lines << "- [Home (English)](#{base_url}/en/)"
      lines << "- [Publications (发表论文)](#{base_url}/publications/) | [English](#{base_url}/en/publications/)"
      lines << "- [Research (研究方向)](#{base_url}/research/) | [English](#{base_url}/en/research/)"
      lines << "- [Awards (获奖情况)](#{base_url}/portfolio/) | [English](#{base_url}/en/portfolio/)"
      lines << "- [Talks & Academic Service (学术报告与参会)](#{base_url}/talks/) | [English](#{base_url}/en/talks/)"
      lines << "- [Curriculum Vitae (中文简历)](#{base_url}/cv/) | [English CV](#{base_url}/en/cv/) | [CV PDF](#{base_url}/CV-YuZhu-NJU.pdf)"
      lines << ""
      lines << "## Machine-Readable Exports"
      lines << "- [BibTeX Bibliography](#{base_url}/exports/publications.bib)"
      lines << "- [RIS Bibliography](#{base_url}/exports/publications.ris)"
      lines << "- [CSL-JSON Bibliography](#{base_url}/exports/publications.csl.json)"
      lines << "- [Full Academic Profile & Citations (llms-full.txt)](#{base_url}/llms-full.txt)"
      lines << "- [XML Sitemap](#{base_url}/sitemap.xml)"
      lines << ""
      lines << "## Publications (#{publications.length})"
      publications.each_with_index do |p, idx|
        title = p["paper_lang"] == "en" ? p["title_en"] : "#{p['title_zh']} / #{p['title_en']}"
        venue = p["paper_lang"] == "en" ? p["venue_en"] : p["venue_zh"]
        page_url = p["paper_lang"] == "en" ? p["url_en"] : p["url_zh"]
        extra = []
        extra << venue unless venue.empty?
        extra << p["year"].to_s if p["year"]
        extra << "DOI: #{p['doi']}" unless p["doi"].empty?
        extra << "PDF: #{base_url}#{encode_url_path(p['pdf'])}" unless p["pdf"].empty?
        lines << "#{idx + 1}. [#{title}](#{page_url}) — #{extra.join(' | ')}"
      end
      lines << ""
      lines.join("\n")
    end

    def build_llms_full_txt(site, base_url, publications, awards, talks)
      author = build_author_info(site, base_url)
      about_zh = site.pages.find { |p| p.data["translation_key"] == "page-about" && p.data["lang"] == "zh" }
      about_en = site.pages.find { |p| p.data["translation_key"] == "page-about" && p.data["lang"] == "en" }
      research_zh = site.pages.find { |p| p.data["translation_key"] == "page-research" && p.data["lang"] == "zh" }
      research_en = site.pages.find { |p| p.data["translation_key"] == "page-research" && p.data["lang"] == "en" }

      lines = []
      lines << "# #{author['name_zh']} (#{author['name_en']}) — Full Academic Profile"
      lines << ""
      lines << "- Chinese Name: #{author['name_zh']}"
      lines << "- English Name: #{author['name_en']} (Yu Zhu)"
      lines << "- Affiliation (ZH): #{author['affiliation_zh']}"
      lines << "- Affiliation (EN): #{author['affiliation_en']}"
      lines << "- Role (ZH): #{author['bio_zh']}"
      lines << "- Role (EN): #{author['bio_en']}"
      lines << "- Email: #{author['email']}"
      lines << "- ORCID: #{author['orcid']}"
      lines << "- Google Scholar: #{author['googlescholar']}"
      lines << "- ResearchGate: #{author['researchgate']}"
      lines << "- Website: #{base_url}/ (ZH) | #{base_url}/en/ (EN)"
      lines << "- Machine Exports: #{base_url}/exports/publications.bib | #{base_url}/exports/publications.ris | #{base_url}/exports/publications.csl.json"
      lines << ""

      if about_zh
        lines << "## Biography (中文简介)"
        lines << clean_markdown_for_llms(about_zh.content)
        lines << ""
      end
      if about_en
        lines << "## Biography (English)"
        lines << clean_markdown_for_llms(about_en.content)
        lines << ""
      end
      if research_zh
        lines << "## Research Interests & Projects (研究方向与课题)"
        lines << clean_markdown_for_llms(research_zh.content)
        lines << ""
      end
      if research_en
        lines << "## Research Interests & Projects (English)"
        lines << clean_markdown_for_llms(research_en.content)
        lines << ""
      end

      lines << "## Publications (#{publications.length})"
      lines << ""
      publications.each_with_index do |p, idx|
        lines << "### #{idx + 1}. #{p['title_zh']}"
        lines << "- English Title: #{p['title_en']}" unless p["title_en"].empty? || p["title_en"] == p["title_zh"]
        lines << "- Date: #{p['date']} | Type: #{p['pub_type']} | Language: #{p['paper_lang']}"
        lines << "- Venue (ZH): #{p['venue_zh']}" unless p["venue_zh"].empty?
        lines << "- Venue (EN): #{p['venue_en']}" unless p["venue_en"].empty? || p["venue_en"] == p["venue_zh"]
        lines << "- Role: #{p['author_role']}#{p['is_corresponding'] ? ' (Corresponding Author)' : ''}" unless p["author_role"].empty?
        lines << "- Indexing: #{p['indexing'].join(', ')}" unless p["indexing"].empty?
        lines << "- DOI: https://doi.org/#{p['doi']}" unless p["doi"].empty?
        lines << "- URLs: #{p['url_zh']} | #{p['url_en']}"
        lines << "- PDF: #{base_url}#{encode_url_path(p['pdf'])}" unless p["pdf"].empty?
        lines << "- TL;DR (ZH): #{p['_tldr_zh']}" unless p["_tldr_zh"].to_s.empty?
        lines << "- TL;DR (EN): #{p['_tldr_en']}" unless p["_tldr_en"].to_s.empty?
        lines << "- GB/T 7714: #{strip_html(p['citation_gbt'])}" unless p["citation_gbt"].empty?
        lines << "- APA 7: #{strip_html(p['citation_apa'])}" unless p["citation_apa"].empty?
        lines << ""
      end

      unless awards.empty?
        lines << "## Awards & Honors (#{awards.length})"
        awards.each do |a|
          lines << "- #{a['title_zh']} / #{a['title_en']} (#{a['award_date']}#{a['award_level'].empty? ? '' : ", #{a['award_level']}"})"
        end
        lines << ""
      end

      unless talks.empty?
        lines << "## Talks, Teaching Assistance & Conferences (#{talks.length})"
        talks.each do |t|
          lines << "- [#{t['category']}] (#{t['date']}) #{t['title_zh']} / #{t['title_en']}"
        end
        lines << ""
      end

      lines.join("\n")
    end

    def clean_markdown_for_llms(text)
      return "" if text.nil?
      text.to_s
        .gsub(/\{%.*?%\}/m, "")
        .gsub(/\{\{.*?\}\}/m, "")
        .gsub(/<[^>]+>/, "")
        .gsub(/\n{3,}/, "\n\n")
        .strip
    end
  end
end
