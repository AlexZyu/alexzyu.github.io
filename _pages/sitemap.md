---
layout: archive
title: "网站地图 / Sitemap"
permalink: /sitemap/
author_profile: true
lang: zh
---

{% include base_path %}

本站全部页面与学术成果索引。搜索引擎也可访问 [XML Sitemap]({{ base_path }}/sitemap.xml)。

<h2>主要页面 / Pages</h2>
<ul>
{% for p in site.pages %}
  {% if p.sitemap == false %}{% continue %}{% endif %}
  {% if p.url contains '/admin' or p.url contains '/exports' or p.url contains '.xml' or p.url contains '.txt' or p.url contains '.json' or p.url contains '.bib' or p.url contains '.ris' or p.url contains '.css' or p.url == '/404.html' or p.url == '/sitemap/' %}{% continue %}{% endif %}
  {% if p.title and p.title != "" %}
    <li><a href="{{ base_path }}{{ p.url }}">{{ p.title }}</a></li>
  {% endif %}
{% endfor %}
</ul>

<h2>发表论文 / Publications</h2>
<h3>中文</h3>
<ul>
{% assign zh_pubs = site.publications | where: "lang", "zh" | sort: "date" | reverse %}
{% for doc in zh_pubs %}
  {% if doc.title and doc.title != "" %}
    <li><a href="{{ base_path }}{{ doc.url }}">{{ doc.title }}</a></li>
  {% endif %}
{% endfor %}
</ul>
<h3>English</h3>
<ul>
{% assign en_pubs = site.publications | where: "lang", "en" | sort: "date" | reverse %}
{% for doc in en_pubs %}
  {% if doc.title and doc.title != "" %}
    <li><a href="{{ base_path }}{{ doc.url }}">{{ doc.title }}</a></li>
  {% endif %}
{% endfor %}
</ul>

<h2>获奖情况 / Awards</h2>
<h3>中文</h3>
<ul>
{% assign zh_awards = site.portfolio | where: "lang", "zh" | sort: "order" %}
{% for doc in zh_awards %}
  {% if doc.title and doc.title != "" %}
    <li><a href="{{ base_path }}{{ doc.url }}">{{ doc.title }}</a></li>
  {% endif %}
{% endfor %}
</ul>
<h3>English</h3>
<ul>
{% assign en_awards = site.portfolio | where: "lang", "en" | sort: "order" %}
{% for doc in en_awards %}
  {% if doc.title and doc.title != "" %}
    <li><a href="{{ base_path }}{{ doc.url }}">{{ doc.title }}</a></li>
  {% endif %}
{% endfor %}
</ul>
