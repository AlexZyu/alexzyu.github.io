# frozen_string_literal: true

module ZhuyuCitation
  ROLE_ORDINALS = {
    1 => "第一作者",
    2 => "第二作者",
    3 => "第三作者",
    4 => "第四作者",
    5 => "第五作者",
    6 => "第六作者",
    7 => "第七作者",
    8 => "第八作者",
    9 => "第九作者",
    10 => "第十作者"
  }.freeze

  GBT_TYPE_TAGS = {
    "journal-article" => "[J]",
    "paper-conference" => "[C]",
    "chapter" => "[M]",
    "preprint" => "[EB/OL]"
  }.freeze

  module_function

  def str(val)
    val.nil? ? "" : val.to_s.strip
  end

  def extract_year(date_val)
    s = date_val.respond_to?(:strftime) ? date_val.strftime("%Y-%m-%d") : str(date_val)
    m = s.match(/\A(\d{4})/)
    m ? m[1] : ""
  end

  def extract_pub_year(pub)
    y = extract_year(pub["published_date"])
    y = extract_year(pub["date"]) if y.empty?
    y
  end

  def author_name_zh(a)
    return str(a) unless a.is_a?(Hash)
    n = str(a["name_zh"])
    n = str(a["name"]) if n.empty?
    n = str(a["name_en"]) if n.empty?
    n
  end

  def author_name_en(a)
    return str(a) unless a.is_a?(Hash)
    n = str(a["name_en"])
    n = str(a["name"]) if n.empty?
    n = str(a["name_zh"]) if n.empty?
    n
  end

  def parse_english_name(raw)
    name = str(raw)
    return ["", ""] if name.empty?

    if name.include?(",")
      parts = name.split(",", 2).map(&:strip)
      [parts[0], parts[1].to_s]
    elsif name =~ /\A[A-Za-z.\-\s']+\z/
      parts = name.split(/\s+/)
      return [parts[0], ""] if parts.length == 1
      [parts[-1], parts[0..-2].join(" ")]
    else
      [name, ""]
    end
  end

  def format_gbt_en_author(raw)
    family, given = parse_english_name(raw)
    return "" if family.empty?
    return family unless family =~ /\A[A-Za-z.\-']+\z/

    initials = given.split(/[\s\-]+/).map do |tok|
      clean = tok.gsub(/[^A-Za-z]/, "")
      clean.empty? ? "" : clean[0].upcase
    end.join

    initials.empty? ? family.upcase : "#{family.upcase} #{initials}"
  end

  def format_apa_author(raw)
    family, given = parse_english_name(raw)
    return "" if family.empty?
    return family unless family =~ /\A[A-Za-z.\-']+\z/

    initials = given.split(/\s+/).map do |tok|
      if tok.include?("-")
        tok.split("-").map do |sub|
          c = sub.gsub(/[^A-Za-z]/, "")
          c.empty? ? "" : "#{c[0].upcase}."
        end.reject(&:empty?).join("-")
      else
        c = tok.gsub(/[^A-Za-z]/, "")
        c.empty? ? "" : "#{c[0].upcase}."
      end
    end.reject(&:empty?).join(" ")

    initials.empty? ? family : "#{family}, #{initials}"
  end

  def decorate_author(text, is_self, corresponding)
    return "" if text.empty?
    label = corresponding ? "#{text}*" : text
    is_self ? "<b>#{label}</b>" : label
  end

  def compute_author_role(authors)
    return { "author_role" => "", "is_corresponding" => false } unless authors.is_a?(Array)

    idx = authors.index { |a| a.is_a?(Hash) && a["is_self"] == true }
    return { "author_role" => "", "is_corresponding" => false } if idx.nil?

    rank = idx + 1
    is_corr = authors[idx]["corresponding"] == true
    if authors.length == 1
      role = is_corr ? "独立作者兼通信作者" : "独立作者"
    else
      base = ROLE_ORDINALS[rank] || "第#{rank}作者"
      role = is_corr ? "#{base}兼通信作者" : base
    end
    { "author_role" => role, "is_corresponding" => is_corr }
  end

  def format_gbt7714(pub)
    override = str(pub["citation_gbt_override"])
    return override unless override.empty?

    paper_lang = str(pub["paper_lang"])
    paper_lang = "zh" if paper_lang.empty?
    pub_type = str(pub["pub_type"])
    type_tag = GBT_TYPE_TAGS[pub_type] || "[J]"
    authors = pub["authors"].is_a?(Array) ? pub["authors"] : []

    shown = authors.length > 3 ? authors[0, 3] : authors
    author_tokens = shown.map do |a|
      is_self = a.is_a?(Hash) && a["is_self"] == true
      corr = a.is_a?(Hash) && a["corresponding"] == true
      base = if paper_lang == "en"
               format_gbt_en_author(author_name_en(a))
             else
               author_name_zh(a)
             end
      decorate_author(base, is_self, corr)
    end.reject(&:empty?)

    author_str = author_tokens.join(", ")
    if authors.length > 3 && !author_str.empty?
      author_str += paper_lang == "en" ? ", et al." : ", 等"
    end

    title = paper_lang == "en" ? str(pub["title_en"]) : str(pub["title_zh"])
    title = str(pub["title_zh"]) if title.empty?
    title = str(pub["title_en"]) if title.empty?
    title_clean = title.sub(/[.。]+\z/, "")

    venue = paper_lang == "en" ? str(pub["venue_en"]) : str(pub["venue_zh"])
    venue = str(pub["venue_zh"]) if venue.empty?
    venue = str(pub["venue_en"]) if venue.empty?

    year = extract_pub_year(pub)
    vol = str(pub["volume"])
    iss = str(pub["issue"])
    pgs = str(pub["pages"])
    doi = str(pub["doi"]).sub(%r{\Ahttps?://(?:dx\.)?doi\.org/}i, "")

    pub_part = [venue, year].reject(&:empty?).join(", ")
    if !vol.empty? && !iss.empty?
      pub_part += pub_part.empty? ? "#{vol}(#{iss})" : ", #{vol}(#{iss})"
    elsif !vol.empty?
      pub_part += pub_part.empty? ? vol : ", #{vol}"
    elsif !iss.empty?
      pub_part += "(#{iss})"
    end
    pub_part += ": #{pgs}" unless pgs.empty?

    out = ""
    unless author_str.empty?
      out = author_str.end_with?(".") ? "#{author_str} " : "#{author_str}. "
    end
    out += "#{title_clean}#{type_tag}"
    out += ". #{pub_part}" unless pub_part.empty?
    out += "." unless out.end_with?(".")
    if paper_lang == "en" && !doi.empty?
      out += " DOI:#{doi}."
    end
    out
  end

  def format_apa7(pub)
    override = str(pub["citation_apa_override"])
    return override unless override.empty?

    authors = pub["authors"].is_a?(Array) ? pub["authors"] : []
    tokens = authors.map do |a|
      is_self = a.is_a?(Hash) && a["is_self"] == true
      corr = a.is_a?(Hash) && a["corresponding"] == true
      decorate_author(format_apa_author(author_name_en(a)), is_self, corr)
    end.reject(&:empty?)

    author_str = case tokens.length
                 when 0 then ""
                 when 1 then tokens[0]
                 when 2 then "#{tokens[0]}, & #{tokens[1]}"
                 when 3..20 then "#{tokens[0..-2].join(', ')}, & #{tokens[-1]}"
                 else "#{tokens[0, 19].join(', ')}, ... #{tokens[-1]}"
                 end

    year = extract_pub_year(pub)
    year_str = year.empty? ? "(n.d.)." : "(#{year})."

    title = str(pub["title_en"])
    title = str(pub["title_zh"]) if title.empty?
    title_with_punct = title.empty? ? "" : (title =~ /[.?!]\z/ ? title : "#{title}.")

    venue = str(pub["venue_en"])
    venue = str(pub["venue_zh"]) if venue.empty?
    vol = str(pub["volume"])
    iss = str(pub["issue"])
    pgs = str(pub["pages"])
    doi = str(pub["doi"]).sub(%r{\Ahttps?://(?:dx\.)?doi\.org/}i, "")

    source_part = ""
    unless venue.empty?
      if !vol.empty? && !iss.empty?
        source_part = "<i>#{venue}</i>, <i>#{vol}</i>(#{iss})"
      elsif !vol.empty?
        source_part = "<i>#{venue}</i>, <i>#{vol}</i>"
      elsif !iss.empty?
        source_part = "<i>#{venue}</i>, (#{iss})"
      else
        source_part = "<i>#{venue}</i>"
      end
    end
    unless pgs.empty?
      source_part += source_part.empty? ? pgs : ", #{pgs}"
    end
    source_part += "." if !source_part.empty? && !source_part.end_with?(".")

    parts = []
    parts << author_str unless author_str.empty?
    parts << year_str
    parts << title_with_punct unless title_with_punct.empty?
    parts << source_part unless source_part.empty?
    out = parts.join(" ")
    out += " https://doi.org/#{doi}" unless doi.empty?
    out.strip
  end

  def compute_missing_fields(item, kind)
    missing = []
    case kind.to_sym
    when :publication
      pub_type = str(item["pub_type"])
      status = str(item["status"])
      status = "published" if status.empty?
      doi = str(item["doi"])
      doi_exempt = item["doi_exempt"] == true
      vol = str(item["volume"])
      iss = str(item["issue"])
      pgs = str(item["pages"])
      pdf = str(item["pdf"])
      indexing = Array(item["indexing"]).map { |x| str(x) }.reject(&:empty?)
      funding = Array(item["funding"]).map { |x| str(x) }.reject(&:empty?)
      tldr_zh = str(item["tldr_zh"])
      tldr_en = str(item["tldr_en"])
      kw_zh = Array(item["keywords_zh"]).map { |x| str(x) }.reject(&:empty?)
      kw_en = Array(item["keywords_en"]).map { |x| str(x) }.reject(&:empty?)

      missing << "missing_doi" if pub_type == "journal-article" && doi.empty? && !doi_exempt
      missing << "missing_vol_issue" if pub_type == "journal-article" && status == "published" && vol.empty? && iss.empty?
      missing << "missing_pages" if pub_type == "journal-article" && status == "published" && pgs.empty?
      missing << "missing_pdf" if pdf.empty?
      missing << "missing_indexing" if indexing.empty?
      missing << "missing_funding" if funding.empty?
      missing << "missing_tldr" if tldr_zh.empty? || tldr_en.empty?
      missing << "missing_keywords" if kw_zh.empty? && kw_en.empty?
    when :award
      missing << "missing_date" if str(item["date"]).empty?
      missing << "missing_level" if str(item["level"]).empty?
      missing << "missing_issuer_zh" if str(item["issuer_zh"]).empty?
      missing << "missing_issuer_en" if str(item["issuer_en"]).empty?
    when :talk
      missing << "missing_date" if str(item["date"]).empty?
      missing << "missing_title_en" if str(item["title_en"]).empty?
      missing << "missing_location_zh" if str(item["location_zh"]).empty?
    end
    missing
  end
end
