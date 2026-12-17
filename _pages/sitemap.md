---
layout: archive
title: "网站地图 / Sitemap"
permalink: /sitemap/
author_profile: true
---

{% include base_path %}

本站全部页面与学术成果索引。搜索引擎也可访问 [XML Sitemap]({{ base_path }}/sitemap.xml)。

<h2>主要页面 / Pages</h2>
<ul>
{% for p in site.pages %}
  {% if p.sitemap == false %}{% continue %}{% endif %}
  {% if p.url contains '.xml' or p.url contains '.txt' or p.url contains '.json' or p.url contains '.css' or p.url == '/404.html' or p.url == '/sitemap/' %}{% continue %}{% endif %}
  {% assign p_title = p.title %}
  {% if p.lang == "en" and p.source_collection and p.translation_key %}
    {% assign bm_items = site[p.source_collection] %}
    {% assign bm_candidates = bm_items | where: "translation_key", p.translation_key %}
    {% assign bm_source = bm_candidates | where: "lang", "zh" | first %}
    {% if bm_source.title_en %}{% assign p_title = bm_source.title_en %}{% endif %}
  {% endif %}
  {% if p_title and p_title != "" %}
    <li><a href="{{ base_path }}{{ p.url }}">{{ p_title }}</a></li>
  {% endif %}
{% endfor %}
</ul>

{% for collection in site.collections %}
  {% if collection.output == true and collection.label != "posts" and collection.docs.size > 0 %}
    <h2>{% if collection.label == "publications" %}发表论文 / Publications{% elsif collection.label == "portfolio" %}获奖情况 / Awards{% else %}{{ collection.label }}{% endif %}</h2>
    <ul>
    {% for doc in collection.docs reversed %}
      {% if doc.title and doc.title != "" %}
        <li><a href="{{ base_path }}{{ doc.url }}">{{ doc.title }}</a></li>
      {% endif %}
    {% endfor %}
    </ul>
  {% endif %}
{% endfor %}
