# frozen_string_literal: true

require "uri"

module ZhuyuBilingual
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
    },
    "talks" => {
      "zh" => { "permalink" => "/talks/", "translation_url" => "/en/talks/", "layout" => "archive" },
      "en" => { "permalink" => "/en/talks/", "translation_url" => "/talks/", "layout" => "archive" }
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

  def self.apply!(site)
    apply_publications!(site)
    apply_portfolio!(site)
    apply_core_pages!(site)
  end

  def self.apply_publications!(site)
    col = site.collections["publications"]
    return unless col

    by_lang = { "zh" => [], "en" => [] }

    col.docs.each do |doc|
      rel = doc.relative_path.to_s
      m = rel.match(%r{\A_publications/(zh|en)/(.+)\.[^.]+\z})
      next unless m

      lang = m[1]
      slug = m[2]
      permalink = lang == "zh" ? "/publication/#{slug}" : "/en/publication/#{slug}/"
      translation_url = lang == "zh" ? "/en/publication/#{slug}/" : "/publication/#{slug}"

      doc.data["lang"] = lang
      doc.data["slug_key"] = slug
      doc.data["permalink"] = permalink
      doc.data["translation_key"] = "publication-#{slug}"
      doc.data["translation_url"] = translation_url
      doc.data["layout"] = "single" if doc.data["layout"].nil? || doc.data["layout"].to_s.empty?
      doc.data["author_profile"] = true unless doc.data.key?("author_profile")

      if doc.data["pdf"] && !doc.data["pdf"].to_s.strip.empty?
        doc.data["pdf_encoded_url"] = encode_url_path(doc.data["pdf"])
        doc.data["pdf_absolute_encoded_url"] = absolute_encoded_url(site, doc.data["pdf"])
      end

      doc.instance_variable_set(:@url, nil)
      by_lang[lang] << doc
    end

    by_lang.each_value do |docs|
      sorted = docs.sort_by { |d| [d.data["date"].to_s, d.data["slug_key"].to_s] }
      sorted.each_with_index do |doc, idx|
        doc.data["prev_in_lang"] = idx > 0 ? sorted[idx - 1] : nil
        doc.data["next_in_lang"] = idx < sorted.length - 1 ? sorted[idx + 1] : nil
      end
    end
  end

  def self.apply_portfolio!(site)
    col = site.collections["portfolio"]
    return unless col

    by_lang = { "zh" => [], "en" => [] }

    col.docs.each do |doc|
      rel = doc.relative_path.to_s
      m = rel.match(%r{\A_portfolio/(zh|en)/(.+)\.[^.]+\z})
      next unless m

      lang = m[1]
      slug = m[2]
      permalink = lang == "zh" ? "/portfolio/#{slug}/" : "/en/portfolio/#{slug}/"
      translation_url = lang == "zh" ? "/en/portfolio/#{slug}/" : "/portfolio/#{slug}/"

      doc.data["lang"] = lang
      doc.data["slug_key"] = slug
      doc.data["permalink"] = permalink
      doc.data["translation_key"] = "portfolio-#{slug}"
      doc.data["translation_url"] = translation_url
      doc.data["layout"] = "single" if doc.data["layout"].nil? || doc.data["layout"].to_s.empty?
      doc.data["author_profile"] = true unless doc.data.key?("author_profile")

      doc.instance_variable_set(:@url, nil)
      by_lang[lang] << doc
    end

    by_lang.each_value do |docs|
      sorted = docs.sort_by { |d| [d.data["order"].to_i, d.data["slug_key"].to_s] }
      sorted.each_with_index do |doc, idx|
        doc.data["prev_in_lang"] = idx > 0 ? sorted[idx - 1] : nil
        doc.data["next_in_lang"] = idx < sorted.length - 1 ? sorted[idx + 1] : nil
      end
    end
  end

  def self.apply_core_pages!(site)
    site.pages.each do |page|
      path = page.path.to_s
      m = path.match(%r{\A_pages/core/(zh|en)/(about|cv|research|talks)\.[^.]+\z})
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

  class BilingualDefaultsGenerator < Jekyll::Generator
    safe false
    priority :highest

    def generate(site)
      ZhuyuBilingual.apply!(site)
    end
  end
end

Jekyll::Hooks.register :site, :post_read do |site|
  ZhuyuBilingual.apply!(site)
end
