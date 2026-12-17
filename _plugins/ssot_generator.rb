# frozen_string_literal: true

require "uri"
require "cgi"
require "time"
require "yaml"
require_relative "citation_formatter"

module ZhuyuSSOT
  CORE_PAGE_RULES = {
    "about" => {
      "zh" => { "permalink" => "/", "translation_url" => "/en/", "layout" => "single", "redirect_from" => ["/about/", "/about.html"] },
      "en" => { "permalink" => "/en/", "translation_url" => "/", "layout" => "single" }
    },
    "cv" => {
      "zh" => { "permalink" => "/cv/", "translation_url" => "/en/cv/", "layout" => "archive", "redirect_from" => ["/resume"] },
      "en" => { "permalink" => "/en/cv/", "translation_url" => "/cv/", "layout" => "archive" }
    },
    "research" => {
      "zh" => { "permalink" => "/research/", "translation_url" => "/en/research/", "layout" => "archive" },
      "en" => { "permalink" => "/en/research/", "translation_url" => "/research/", "layout" => "archive" }
    }
  }.freeze

  def self.encode_url_path(path)
    return nil if path.nil? || path.to_s.strip.empty?
    raw = path.to_s.strip
    return raw if raw.start_with?("http://", "https://")
    normalized = raw.start_with?("/") ? raw : "/#{raw}"
    normalized.split("/", -1).map { |seg| URI.encode_www_form_component(seg).gsub("+", "%20") }.join("/")
  end

  def self.absolute_encoded_url(site, path)
    encoded = encode_url_path(path)
    return nil if encoded.nil? || encoded.empty?
    return encoded if encoded.start_with?("http://", "https://")
    base = "#{site.config['url']}#{site.config['baseurl']}".sub(%r{/+\z}, "")
    "#{base}#{encoded}"
  end

  def self.parse_pub_time(date_val)
    return date_val if date_val.is_a?(Time)
    s = date_val.respond_to?(:strftime) ? date_val.strftime("%Y-%m-%d") : date_val.to_s.strip
    if (m = s.match(/\A(\d{4})-(\d{1,2})-(\d{1,2})/))
      Time.new(m[1].to_i, m[2].to_i, m[3].to_i, 0, 0, 0, "+08:00")
    else
      nil
    end
  end

  def self.apply_core_pages!(site)
    site.pages.each do |page|
      path = page.path.to_s
      m = path.match(%r{\A_pages/core/(zh|en)/(about|cv|research)\.[^.]+\z})
      next unless m

      lang = m[1]
      key = m[2]
      rule = CORE_PAGE_RULES.dig(key, lang)
      next unless rule

      page.data["lang"] = lang
      page.data["permalink"] = rule["permalink"]
      page.data["translation_key"] = "page-#{key}"
      page.data["translation_url"] = rule["translation_url"]
      page.data["layout"] = rule["layout"]
      page.data["author_profile"] = true unless page.data.key?("author_profile")

      if rule["redirect_from"] && (page.data["redirect_from"].nil? || page.data["redirect_from"].empty?)
        page.data["redirect_from"] = rule["redirect_from"].dup
      end

      page.instance_variable_set(:@url, nil)
    end
  end

  class SSOTGenerator < Jekyll::Generator
    safe false
    priority :highest

    def generate(site)
      ZhuyuSSOT.apply_core_pages!(site)
      generate_publications!(site)
      generate_awards!(site)
      generate_talks!(site)
    end

    private

    def load_data_array(site, key)
      val = site.data[key]
      return val if val.is_a?(Array)
      path = File.join(site.source, "_data", "#{key}.yml")
      return [] unless File.file?(path)
      loaded = YAML.safe_load(File.read(path, encoding: "utf-8"), [Date, Time])
      loaded.is_a?(Array) ? loaded : []
    end

    def generate_publications!(site)
      raw_pubs = load_data_array(site, "publications")
      return if raw_pubs.empty?

      sorted_desc = raw_pubs.sort_by { |p| [p["date"].to_s, p["slug"].to_s] }.reverse

      zh_pages = []
      en_pages = []
      pubs_zh_data = []
      pubs_en_data = []

      sorted_desc.each do |pub|
        slug = ZhuyuCitation.str(pub["slug"])
        next if slug.empty?

        date_str = pub["date"].respond_to?(:strftime) ? pub["date"].strftime("%Y-%m-%d") : ZhuyuCitation.str(pub["date"])
        date_obj = ZhuyuSSOT.parse_pub_time(date_str)
        published_date = pub["published_date"].respond_to?(:strftime) ? pub["published_date"].strftime("%Y-%m-%d") : ZhuyuCitation.str(pub["published_date"])
        uploaded_at = pub["uploaded_at"].respond_to?(:strftime) ? pub["uploaded_at"].strftime("%Y-%m-%d") : ZhuyuCitation.str(pub["uploaded_at"])
        updated_at = pub["updated_at"].respond_to?(:strftime) ? pub["updated_at"].strftime("%Y-%m-%d") : ZhuyuCitation.str(pub["updated_at"])
        last_mod_obj = ZhuyuSSOT.parse_pub_time(updated_at) || ZhuyuSSOT.parse_pub_time(uploaded_at) || date_obj
        role_info = ZhuyuCitation.compute_author_role(pub["authors"])
        citation_gbt = ZhuyuCitation.format_gbt7714(pub)
        citation_apa = ZhuyuCitation.format_apa7(pub)
        missing = ZhuyuCitation.compute_missing_fields(pub, :publication)
        pdf = ZhuyuCitation.str(pub["pdf"])
        pdf_encoded = ZhuyuSSOT.encode_url_path(pdf)
        pdf_abs = ZhuyuSSOT.absolute_encoded_url(site, pdf)
        ext_url = ZhuyuCitation.str(pub["external_url"])
        doi = ZhuyuCitation.str(pub["doi"]).sub(%r{\Ahttps?://(?:dx\.)?doi\.org/}i, "")

        url_zh = "/publication/#{slug}"
        url_en = "/en/publication/#{slug}/"

        # Build ZH page
        zh_note = ZhuyuCitation.str(pub["note_zh"])
        zh_body = build_pub_body(zh_note, pdf, pdf_encoded, ext_url, "zh")
        zh_excerpt = build_pub_excerpt(zh_note, pdf, pdf_encoded, "zh")

        zh_page = Jekyll::PageWithoutAFile.new(site, site.source, "publication", "#{slug}.md")
        zh_page.content = zh_body
        zh_page.data.merge!(
          "layout" => "single",
          "author_profile" => true,
          "share" => true,
          "comments" => true,
          "is_publication" => true,
          "collection_type" => "publications",
          "lang" => "zh",
          "slug" => slug,
          "permalink" => url_zh,
          "translation_key" => "publication-#{slug}",
          "translation_url" => url_en,
          "title" => ZhuyuCitation.str(pub["title_zh"]),
          "venue" => ZhuyuCitation.str(pub["venue_zh"]),
          "date" => date_obj || date_str,
          "published_date" => published_date,
          "uploaded_at" => uploaded_at,
          "updated_at" => updated_at,
          "last_modified_at" => last_mod_obj,
          "pub_type" => ZhuyuCitation.str(pub["pub_type"]),
          "paper_lang" => ZhuyuCitation.str(pub["paper_lang"]),
          "status" => ZhuyuCitation.str(pub["status"]),
          "volume" => ZhuyuCitation.str(pub["volume"]),
          "issue" => ZhuyuCitation.str(pub["issue"]),
          "pages" => ZhuyuCitation.str(pub["pages"]),
          "doi" => doi,
          "doi_exempt" => pub["doi_exempt"] == true,
          "pdf" => pdf,
          "pdf_encoded_url" => pdf_encoded,
          "pdf_absolute_encoded_url" => pdf_abs,
          "external_url" => ext_url,
          "indexing" => Array(pub["indexing"]),
          "funding" => Array(pub["funding"]),
          "authors" => Array(pub["authors"]),
          "author_role" => role_info["author_role"],
          "is_corresponding" => role_info["is_corresponding"],
          "keywords" => Array(pub["keywords_zh"]),
          "tldr" => ZhuyuCitation.str(pub["tldr_zh"]),
          "citation" => citation_gbt,
          "excerpt" => zh_excerpt,
          "missing_fields" => missing
        )
        zh_page.instance_variable_set(:@url, nil)
        site.pages << zh_page
        zh_pages << zh_page

        # Build EN page
        en_note = ZhuyuCitation.str(pub["note_en"])
        en_body = build_pub_body(en_note, pdf, pdf_encoded, ext_url, "en")
        en_excerpt = build_pub_excerpt(en_note, pdf, pdf_encoded, "en")

        en_page = Jekyll::PageWithoutAFile.new(site, site.source, "en/publication/#{slug}", "index.md")
        en_page.content = en_body
        en_page.data.merge!(
          "layout" => "single",
          "author_profile" => true,
          "share" => true,
          "comments" => true,
          "is_publication" => true,
          "collection_type" => "publications",
          "lang" => "en",
          "slug" => slug,
          "permalink" => url_en,
          "translation_key" => "publication-#{slug}",
          "translation_url" => url_zh,
          "title" => ZhuyuCitation.str(pub["title_en"]),
          "venue" => ZhuyuCitation.str(pub["venue_en"]),
          "date" => date_obj || date_str,
          "published_date" => published_date,
          "uploaded_at" => uploaded_at,
          "updated_at" => updated_at,
          "last_modified_at" => last_mod_obj,
          "pub_type" => ZhuyuCitation.str(pub["pub_type"]),
          "paper_lang" => ZhuyuCitation.str(pub["paper_lang"]),
          "status" => ZhuyuCitation.str(pub["status"]),
          "volume" => ZhuyuCitation.str(pub["volume"]),
          "issue" => ZhuyuCitation.str(pub["issue"]),
          "pages" => ZhuyuCitation.str(pub["pages"]),
          "doi" => doi,
          "doi_exempt" => pub["doi_exempt"] == true,
          "pdf" => pdf,
          "pdf_encoded_url" => pdf_encoded,
          "pdf_absolute_encoded_url" => pdf_abs,
          "external_url" => ext_url,
          "indexing" => Array(pub["indexing"]),
          "funding" => Array(pub["funding"]),
          "authors" => Array(pub["authors"]),
          "author_role" => role_info["author_role"],
          "is_corresponding" => role_info["is_corresponding"],
          "keywords" => Array(pub["keywords_en"]),
          "tldr" => ZhuyuCitation.str(pub["tldr_en"]),
          "citation" => citation_apa,
          "excerpt" => en_excerpt,
          "missing_fields" => missing
        )
        en_page.instance_variable_set(:@url, nil)
        site.pages << en_page
        en_pages << en_page

        pubs_zh_data << {
          "slug" => slug,
          "title" => zh_page.data["title"],
          "url" => url_zh,
          "date" => zh_page.data["date"],
          "published_date" => published_date,
          "uploaded_at" => uploaded_at,
          "updated_at" => updated_at,
          "venue" => zh_page.data["venue"],
          "citation" => citation_gbt,
          "pdf" => pdf,
          "excerpt" => zh_excerpt,
          "collection" => "publications",
          "collection_type" => "publications"
        }

        pubs_en_data << {
          "slug" => slug,
          "title" => en_page.data["title"],
          "url" => url_en,
          "date" => en_page.data["date"],
          "published_date" => published_date,
          "uploaded_at" => uploaded_at,
          "updated_at" => updated_at,
          "venue" => en_page.data["venue"],
          "citation" => citation_apa,
          "pdf" => pdf,
          "excerpt" => en_excerpt,
          "collection" => "publications",
          "collection_type" => "publications"
        }
      end

      # Wire same-language prev/next (chronological: older = prev, newer = next)
      [zh_pages, en_pages].each do |plist|
        asc = plist.reverse
        asc.each_with_index do |pg, idx|
          pg.data["prev_in_lang"] = idx > 0 ? asc[idx - 1] : nil
          pg.data["next_in_lang"] = idx < asc.length - 1 ? asc[idx + 1] : nil
        end
      end

      site.data["pubs_zh"] = pubs_zh_data
      site.data["pubs_en"] = pubs_en_data
    end

    def build_pub_body(note, pdf, pdf_encoded, external_url, lang)
      parts = []
      parts << note unless note.empty?
      safe_pdf = pdf_encoded.to_s
      if !pdf.empty? && !safe_pdf.empty? && !note.include?(pdf) && !note.include?(safe_pdf)
        label = lang == "en" ? "Download the paper" : "下载本文"
        parts << %(<a href="#{CGI.escapeHTML(safe_pdf)}" target="_blank" rel="noopener noreferrer">#{label}</a>)
      elsif !external_url.empty? && !note.include?(external_url) && note.empty?
        label = lang == "en" ? "View publication" : "查看论文链接"
        parts << %(<a href="#{CGI.escapeHTML(external_url)}" target="_blank" rel="noopener noreferrer">#{label}</a>)
      end
      parts.join("\n\n")
    end

    def build_pub_excerpt(note, pdf, pdf_encoded, lang)
      safe_pdf = pdf_encoded.to_s
      if !pdf.empty? && !safe_pdf.empty?
        label = lang == "en" ? "Download the paper" : "下载本文"
        %(<a href="#{CGI.escapeHTML(safe_pdf)}" target="_blank" rel="noopener noreferrer">#{label}</a>)
      elsif !note.empty?
        note.split(/\n\n+/).first.to_s.strip
      else
        ""
      end
    end

    def generate_awards!(site)
      raw_awards = load_data_array(site, "awards")
      return if raw_awards.empty?

      sorted = raw_awards.sort_by { |a| [a["order"].to_i, a["slug"].to_s] }

      zh_pages = []
      en_pages = []
      awards_zh_data = []
      awards_en_data = []

      sorted.each do |award|
        slug = ZhuyuCitation.str(award["slug"])
        next if slug.empty?

        order = award["order"].to_i
        award_date = award["date"].respond_to?(:strftime) ? award["date"].strftime("%Y-%m-%d") : ZhuyuCitation.str(award["date"])
        uploaded_at = award["uploaded_at"].respond_to?(:strftime) ? award["uploaded_at"].strftime("%Y-%m-%d") : ZhuyuCitation.str(award["uploaded_at"])
        updated_at = award["updated_at"].respond_to?(:strftime) ? award["updated_at"].strftime("%Y-%m-%d") : ZhuyuCitation.str(award["updated_at"])
        last_mod_obj = ZhuyuSSOT.parse_pub_time(updated_at) || ZhuyuSSOT.parse_pub_time(uploaded_at)
        level = ZhuyuCitation.str(award["level"])
        link = ZhuyuCitation.str(award["link"])

        url_zh = "/portfolio/#{slug}/"
        url_en = "/en/portfolio/#{slug}/"

        zh_summary = ZhuyuCitation.str(award["summary_zh"])
        zh_detail = ZhuyuCitation.str(award["detail_zh"])
        zh_body = build_award_body(zh_detail, zh_summary, link, "zh")

        en_summary = ZhuyuCitation.str(award["summary_en"])
        en_detail = ZhuyuCitation.str(award["detail_en"])
        en_body = build_award_body(en_detail, en_summary, link, "en")

        zh_page = Jekyll::PageWithoutAFile.new(site, site.source, "portfolio/#{slug}", "index.md")
        zh_page.content = zh_body
        zh_page.data.merge!(
          "layout" => "single",
          "author_profile" => true,
          "share" => true,
          "comments" => true,
          "is_award" => true,
          "collection_type" => "portfolio",
          "lang" => "zh",
          "slug" => slug,
          "order" => order,
          "award_date" => award_date,
          "award_level" => level,
          "uploaded_at" => uploaded_at,
          "updated_at" => updated_at,
          "last_modified_at" => last_mod_obj,
          "issuer" => ZhuyuCitation.str(award["issuer_zh"]),
          "permalink" => url_zh,
          "translation_key" => "portfolio-#{slug}",
          "translation_url" => url_en,
          "title" => ZhuyuCitation.str(award["title_zh"]),
          "excerpt" => zh_summary
        )
        zh_page.instance_variable_set(:@url, nil)
        site.pages << zh_page
        zh_pages << zh_page

        en_page = Jekyll::PageWithoutAFile.new(site, site.source, "en/portfolio/#{slug}", "index.md")
        en_page.content = en_body
        en_page.data.merge!(
          "layout" => "single",
          "author_profile" => true,
          "share" => true,
          "comments" => true,
          "is_award" => true,
          "collection_type" => "portfolio",
          "lang" => "en",
          "slug" => slug,
          "order" => order,
          "award_date" => award_date,
          "award_level" => level,
          "uploaded_at" => uploaded_at,
          "updated_at" => updated_at,
          "last_modified_at" => last_mod_obj,
          "issuer" => ZhuyuCitation.str(award["issuer_en"]),
          "permalink" => url_en,
          "translation_key" => "portfolio-#{slug}",
          "translation_url" => url_zh,
          "title" => ZhuyuCitation.str(award["title_en"]),
          "excerpt" => en_summary
        )
        en_page.instance_variable_set(:@url, nil)
        site.pages << en_page
        en_pages << en_page

        awards_zh_data << {
          "slug" => slug,
          "order" => order,
          "title" => zh_page.data["title"],
          "url" => url_zh,
          "uploaded_at" => uploaded_at,
          "updated_at" => updated_at,
          "excerpt" => zh_summary,
          "collection" => "portfolio",
          "collection_type" => "portfolio"
        }

        awards_en_data << {
          "slug" => slug,
          "order" => order,
          "title" => en_page.data["title"],
          "url" => url_en,
          "uploaded_at" => uploaded_at,
          "updated_at" => updated_at,
          "excerpt" => en_summary,
          "collection" => "portfolio",
          "collection_type" => "portfolio"
        }
      end

      [zh_pages, en_pages].each do |plist|
        plist.each_with_index do |pg, idx|
          pg.data["prev_in_lang"] = idx > 0 ? plist[idx - 1] : nil
          pg.data["next_in_lang"] = idx < plist.length - 1 ? plist[idx + 1] : nil
        end
      end

      site.data["awards_zh"] = awards_zh_data
      site.data["awards_en"] = awards_en_data
    end

    def build_award_body(detail, summary, link, lang)
      body = detail.empty? ? summary : detail
      if !link.empty? && !body.include?(link)
        label = lang == "en" ? "More details" : "相关链接"
        body = body.empty? ? "[#{label}](#{link})" : "#{body}\n\n[#{label}](#{link})"
      end
      body
    end

    def generate_talks!(site)
      raw_talks = load_data_array(site, "talks")
      return if raw_talks.empty?

      zh_md = render_talks_markdown(raw_talks, "zh")
      en_md = render_talks_markdown(raw_talks, "en")
      latest_talk_mod = raw_talks.map { |t|
        v = t["updated_at"] || t["uploaded_at"]
        v.respond_to?(:strftime) ? v.strftime("%Y-%m-%d") : ZhuyuCitation.str(v)
      }.reject(&:empty?).max
      talks_last_mod_obj = ZhuyuSSOT.parse_pub_time(latest_talk_mod)

      zh_page = Jekyll::PageWithoutAFile.new(site, site.source, "talks", "index.md")
      zh_page.content = zh_md
      zh_page.data.merge!(
        "layout" => "archive",
        "author_profile" => true,
        "lang" => "zh",
        "title" => "报告",
        "permalink" => "/talks/",
        "translation_key" => "page-talks",
        "translation_url" => "/en/talks/",
        "last_modified_at" => talks_last_mod_obj
      )
      zh_page.instance_variable_set(:@url, nil)
      site.pages << zh_page

      en_page = Jekyll::PageWithoutAFile.new(site, site.source, "en/talks", "index.md")
      en_page.content = en_md
      en_page.data.merge!(
        "layout" => "archive",
        "author_profile" => true,
        "lang" => "en",
        "title" => "Talks",
        "permalink" => "/en/talks/",
        "translation_key" => "page-talks",
        "translation_url" => "/talks/",
        "last_modified_at" => talks_last_mod_obj
      )
      en_page.instance_variable_set(:@url, nil)
      site.pages << en_page
    end

    def render_talks_markdown(talks, lang)
      sections = [
        ["talk", lang == "en" ? "## Academic Talks" : "## 学术报告"],
        ["teaching", lang == "en" ? "## Teaching Assistance" : "## 辅助教学"],
        ["conference", lang == "en" ? "## Conferences Attended" : "## 参加会议"]
      ]

      blocks = []
      sections.each do |cat, heading|
        items = talks.select { |t| ZhuyuCitation.str(t["category"]) == cat }
        next if items.empty?

        lines = [heading, ""]
        items.each do |t|
          title = ZhuyuCitation.str(lang == "en" ? t["title_en"] : t["title_zh"])
          title = ZhuyuCitation.str(t["title_zh"]) if title.empty?
          event = ZhuyuCitation.str(lang == "en" ? t["event_en"] : t["event_zh"])
          loc = ZhuyuCitation.str(lang == "en" ? t["location_en"] : t["location_zh"])
          role = ZhuyuCitation.str(lang == "en" ? t["role_en"] : t["role_zh"])
          note = ZhuyuCitation.str(lang == "en" ? t["note_en"] : t["note_zh"])
          link = ZhuyuCitation.str(t["link"])
          date_str = t["date"].respond_to?(:strftime) ? t["date"].strftime("%Y-%m-%d") : ZhuyuCitation.str(t["date"])

          heading_title = (!link.empty? && cat == "conference" && !title.include?("](")) ? "[#{title}](#{link})" : title
          lines << "### #{heading_title}"

          if cat == "teaching"
            desc = [note, role, event].reject(&:empty?).join(" · ")
            lines << desc unless desc.empty?
          else
            unless date_str.empty?
              lines << (lang == "en" ? "- Date: #{date_str}" : "- 时间：#{date_str}")
            end
            venue_parts = []
            venue_parts << loc unless loc.empty?
            if !event.empty?
              ev = (!link.empty? && cat == "talk" && !event.include?("](")) ? "[#{event}](#{link})" : event
              venue_parts << ev
            end
            unless venue_parts.empty?
              lines << (lang == "en" ? "- Venue: #{venue_parts.join(' · ')}" : "- 地点：#{venue_parts.join(' · ')}")
            end
            unless role.empty?
              lines << (lang == "en" ? "- Role: #{role}" : "- 身份：#{role}")
            end
            unless note.empty?
              lines << (lang == "en" ? "- Note: #{note}" : "- 备注：#{note}")
            end
          end
          lines << ""
        end
        blocks << lines.join("\n").strip
      end

      blocks.join("\n\n---\n\n") + "\n"
    end
  end
end

Jekyll::Hooks.register :site, :post_read do |site|
  ZhuyuSSOT.apply_core_pages!(site)
end
