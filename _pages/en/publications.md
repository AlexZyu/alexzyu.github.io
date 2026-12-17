---
layout: archive
permalink: /en/publications/
author_profile: true
lang: en
translation_url: /publications/
source_collection: pages
translation_key: page-publications
---

{% include base_path %}

{% for post in site.publications reversed %}
  {% include archive-single.html %}
{% endfor %}

{% include bilingual-entry-content.html %}
