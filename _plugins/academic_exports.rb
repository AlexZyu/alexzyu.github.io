# frozen_string_literal: true

require "json"
require "date"
require "time"
require "uri"
require "yaml"
require_relative "citation_formatter"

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
        "publications" => publications,
        "awards" => awards,
        "talks" => talks
      }
      exports_json = JSON.pretty_generate(exports_payload) + "\n"

      llms_txt = build_llms_txt(site, base_url, publications)
      llms_full_txt = build_llms_full_txt(site, base_url, publications, awards, talks)

      add_generated_file(site, "exports", "publications.bib", bib_content)
      add_generated_file(site, "exports", "publications.ris", ris_content)
      add_generated_file(site, "exports", "publications.csl.json", csl_content)
      add_generated_file(site, "", "llms.txt", llms_txt)
      add_generated_file(site, "", "llms-full.txt", llms_full_txt)
      add_generated_file(site, "admin/data", "exports.json", exports_json)
    end

    private

    def add_generated_file(site, dir, name, content)
      rel = "/#{[dir, name].reject(&:empty?).join('/')}"
      site.static_files.reject! { |f| f.relative_path == rel }
      site.static_files << GeneratedStaticFile.new(site, site.source, dir, name, content)
    end

    def load_data_array(site, key)
      val = site.data[key]
      return val if val.is_a?(Array)
      path = File.join(site.source, "_data", "#{key}.yml")
      return [] unless File.file?(path)
      loaded = YAML.safe_load(File.read(path, encoding: "utf-8"), [Date, Time])
      loaded.is_a?(Array) ? loaded : []
    end

    def strip_html(str)
      return "" if str.nil?
      str.to_s.gsub(/<[^>]+>/, "").gsub(/\s+/, " ").strip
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
      raw_pubs = load_data_array(site, "publications")
      sorted = raw_pubs.sort_by { |p| [normalize_date_str(p["date"]), p["slug"].to_s] }.reverse

      used_keys = {}
      sorted.map do |pub|
        slug = ZhuyuCitation.str(pub["slug"])
        date_str = normalize_date_str(pub["date"])
        published_date = normalize_date_str(pub["published_date"])
        uploaded_at = normalize_date_str(pub["uploaded_at"])
        updated_at = normalize_date_str(pub["updated_at"])
        year_str = ZhuyuCitation.extract_pub_year(pub)
        year = year_str.empty? ? nil : year_str.to_i
        pub_type = ZhuyuCitation.str(pub["pub_type"])
        pub_type = "journal-article" if pub_type.empty?
        paper_lang = ZhuyuCitation.str(pub["paper_lang"])
        paper_lang = "zh" if paper_lang.empty?
        status = ZhuyuCitation.str(pub["status"])
        status = "published" if status.empty?

        title_zh = ZhuyuCitation.str(pub["title_zh"])
        title_en = ZhuyuCitation.str(pub["title_en"])
        venue_zh = ZhuyuCitation.str(pub["venue_zh"])
        venue_en = ZhuyuCitation.str(pub["venue_en"])
        volume = ZhuyuCitation.str(pub["volume"])
        issue = ZhuyuCitation.str(pub["issue"])
        pages = ZhuyuCitation.str(pub["pages"])
        doi = ZhuyuCitation.str(pub["doi"]).sub(%r{\Ahttps?://(?:dx\.)?doi\.org/}i, "")
        doi_exempt = pub["doi_exempt"] == true
        pdf = ZhuyuCitation.str(pub["pdf"])
        external_url = ZhuyuCitation.str(pub["external_url"])
        indexing = Array(pub["indexing"]).map { |x| ZhuyuCitation.str(x) }.reject(&:empty?)
        funding = Array(pub["funding"]).map { |x| ZhuyuCitation.str(x) }.reject(&:empty?)
        keywords_zh = Array(pub["keywords_zh"]).map { |x| ZhuyuCitation.str(x) }.reject(&:empty?)
        keywords_en = Array(pub["keywords_en"]).map { |x| ZhuyuCitation.str(x) }.reject(&:empty?)
        tldr_zh = ZhuyuCitation.str(pub["tldr_zh"])
        tldr_en = ZhuyuCitation.str(pub["tldr_en"])
        note_zh = ZhuyuCitation.str(pub["note_zh"])
        note_en = ZhuyuCitation.str(pub["note_en"])
        authors = normalize_authors(pub["authors"])

        role_info = ZhuyuCitation.compute_author_role(authors)
        citation_gbt = ZhuyuCitation.format_gbt7714(pub)
        citation_apa = ZhuyuCitation.format_apa7(pub)
        missing_fields = ZhuyuCitation.compute_missing_fields(pub, :publication)

        url_zh = "#{base_url}/publication/#{slug}"
        url_en = "#{base_url}/en/publication/#{slug}/"
        bib_key = unique_bibtex_key(slug, year, used_keys)

        entry = {
          "slug" => slug,
          "date" => date_str,
          "published_date" => published_date,
          "uploaded_at" => uploaded_at,
          "updated_at" => updated_at,
          "year" => year,
          "pub_type" => pub_type,
          "paper_lang" => paper_lang,
          "status" => status,
          "title_zh" => title_zh,
          "title_en" => title_en,
          "venue_zh" => venue_zh,
          "venue_en" => venue_en,
          "volume" => volume,
          "issue" => issue,
          "pages" => pages,
          "doi" => doi,
          "doi_exempt" => doi_exempt,
          "pdf" => pdf,
          "external_url" => external_url,
          "url_zh" => url_zh,
          "url_en" => url_en,
          "indexing" => indexing,
          "author_role" => role_info["author_role"],
          "is_corresponding" => role_info["is_corresponding"],
          "funding" => funding,
          "authors" => authors,
          "keywords_zh" => keywords_zh,
          "keywords_en" => keywords_en,
          "tldr_zh" => tldr_zh,
          "tldr_en" => tldr_en,
          "note_zh" => note_zh,
          "note_en" => note_en,
          "citation_gbt_override" => ZhuyuCitation.str(pub["citation_gbt_override"]),
          "citation_apa_override" => ZhuyuCitation.str(pub["citation_apa_override"]),
          "citation_gbt" => citation_gbt,
          "citation_apa" => citation_apa,
          "missing_fields" => missing_fields
        }

        entry["bibtex"] = build_bibtex(entry, bib_key)
        entry["ris"] = build_ris(entry)
        entry["csl"] = build_csl(entry)
        entry
      end
    end

    def normalize_authors(raw)
      return [] unless raw.is_a?(Array)
      raw.map do |a|
        if a.is_a?(Hash)
          zh = ZhuyuCitation.str(a["name_zh"])
          zh = ZhuyuCitation.str(a["name"]) if zh.empty?
          en = ZhuyuCitation.str(a["name_en"])
          {
            "name_zh" => zh,
            "name_en" => en,
            "name" => zh.empty? ? en : zh,
            "is_self" => a["is_self"] == true,
            "corresponding" => a["corresponding"] == true,
            "orcid" => ZhuyuCitation.str(a["orcid"])
          }
        else
          s = ZhuyuCitation.str(a)
          { "name_zh" => s, "name_en" => "", "name" => s, "is_self" => false, "corresponding" => false, "orcid" => "" }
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
      name = prefer_en ? author_hash["name_en"] : author_hash["name_zh"]
      name = author_hash["name_zh"] if name.nil? || name.empty?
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
      name = prefer_en ? author_hash["name_en"] : author_hash["name_zh"]
      name = author_hash["name_zh"] if name.nil? || name.empty?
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
      ris_date = entry["published_date"].to_s.empty? ? entry["date"] : entry["published_date"]
      lines << "PY  - #{entry['year']}" if entry["year"]
      lines << "DA  - #{ris_date.tr('-', '/')}" unless ris_date.empty?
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

      csl_date = entry["published_date"].to_s.empty? ? entry["date"] : entry["published_date"]
      date_parts = if (m = csl_date.match(/\A(\d{4})-(\d{1,2})-(\d{1,2})\z/))
                     [[m[1].to_i, m[2].to_i, m[3].to_i]]
                   elsif (m = csl_date.match(/\A(\d{4})-(\d{1,2})\z/))
                     [[m[1].to_i, m[2].to_i]]
                   elsif (m = csl_date.match(/\A(\d{4})\z/))
                     [[m[1].to_i]]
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
      raw_awards = load_data_array(site, "awards")
      sorted = raw_awards.sort_by { |a| [a["order"].to_i, a["slug"].to_s] }

      sorted.map do |a|
        date_str = normalize_date_str(a["date"])
        uploaded_at = normalize_date_str(a["uploaded_at"])
        updated_at = normalize_date_str(a["updated_at"])
        level = ZhuyuCitation.str(a["level"])
        {
          "slug" => ZhuyuCitation.str(a["slug"]),
          "order" => a["order"].to_i,
          "date" => date_str,
          "award_date" => date_str,
          "uploaded_at" => uploaded_at,
          "updated_at" => updated_at,
          "level" => level,
          "award_level" => level,
          "title_zh" => ZhuyuCitation.str(a["title_zh"]),
          "title_en" => ZhuyuCitation.str(a["title_en"]),
          "issuer_zh" => ZhuyuCitation.str(a["issuer_zh"]),
          "issuer_en" => ZhuyuCitation.str(a["issuer_en"]),
          "summary_zh" => ZhuyuCitation.str(a["summary_zh"]),
          "summary_en" => ZhuyuCitation.str(a["summary_en"]),
          "excerpt_zh" => strip_html(a["summary_zh"]),
          "excerpt_en" => strip_html(a["summary_en"]),
          "detail_zh" => ZhuyuCitation.str(a["detail_zh"]),
          "detail_en" => ZhuyuCitation.str(a["detail_en"]),
          "link" => ZhuyuCitation.str(a["link"]),
          "missing_fields" => ZhuyuCitation.compute_missing_fields(a, :award)
        }
      end
    end

    def collect_talks(site)
      raw_talks = load_data_array(site, "talks")
      raw_talks.map do |t|
        date_str = normalize_date_str(t["date"])
        uploaded_at = normalize_date_str(t["uploaded_at"])
        updated_at = normalize_date_str(t["updated_at"])
        ev_zh = ZhuyuCitation.str(t["event_zh"])
        ev_en = ZhuyuCitation.str(t["event_en"])
        loc_zh = ZhuyuCitation.str(t["location_zh"])
        loc_en = ZhuyuCitation.str(t["location_en"])
        role_zh = ZhuyuCitation.str(t["role_zh"])
        role_en = ZhuyuCitation.str(t["role_en"])
        note_zh = ZhuyuCitation.str(t["note_zh"])
        note_en = ZhuyuCitation.str(t["note_en"])

        meta_zh = [loc_zh, ev_zh, role_zh, note_zh].reject(&:empty?).join(" · ")
        meta_en = [loc_en, ev_en, role_en, note_en].reject(&:empty?).join(" · ")

        {
          "id" => ZhuyuCitation.str(t["id"]),
          "date" => date_str,
          "uploaded_at" => uploaded_at,
          "updated_at" => updated_at,
          "category" => ZhuyuCitation.str(t["category"]),
          "title_zh" => ZhuyuCitation.str(t["title_zh"]),
          "title_en" => ZhuyuCitation.str(t["title_en"]),
          "event_zh" => ev_zh,
          "event_en" => ev_en,
          "location_zh" => loc_zh,
          "location_en" => loc_en,
          "role_zh" => role_zh,
          "role_en" => role_en,
          "link" => ZhuyuCitation.str(t["link"]),
          "note_zh" => note_zh,
          "note_en" => note_en,
          "meta_zh" => meta_zh,
          "meta_en" => meta_en,
          "missing_fields" => ZhuyuCitation.compute_missing_fields(t, :talk)
        }
      end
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
        lines << "- Funding: #{p['funding'].join('; ')}" unless p["funding"].empty?
        lines << "- Keywords (ZH): #{p['keywords_zh'].join(', ')}" unless p["keywords_zh"].empty?
        lines << "- Keywords (EN): #{p['keywords_en'].join(', ')}" unless p["keywords_en"].empty?
        lines << "- DOI: https://doi.org/#{p['doi']}" unless p["doi"].empty?
        lines << "- URLs: #{p['url_zh']} | #{p['url_en']}"
        lines << "- PDF: #{base_url}#{encode_url_path(p['pdf'])}" unless p["pdf"].empty?
        lines << "- TL;DR (ZH): #{p['tldr_zh']}" unless p["tldr_zh"].empty?
        lines << "- TL;DR (EN): #{p['tldr_en']}" unless p["tldr_en"].empty?
        lines << "- GB/T 7714: #{strip_html(p['citation_gbt'])}" unless p["citation_gbt"].empty?
        lines << "- APA 7: #{strip_html(p['citation_apa'])}" unless p["citation_apa"].empty?
        lines << ""
      end

      unless awards.empty?
        lines << "## Awards & Honors (#{awards.length})"
        awards.each do |a|
          lines << "- #{a['title_zh']} / #{a['title_en']} (#{a['date']}#{a['level'].empty? ? '' : ", #{a['level']}"})"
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
