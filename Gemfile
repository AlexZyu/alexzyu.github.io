source "https://rubygems.org"

# Native Jekyll setup (replaces github-pages to allow custom _plugins/*.rb
# in both local development and GitHub Actions deployments).
gem "jekyll", "~> 3.9.3"
gem "kramdown-parser-gfm", "~> 1.1"
gem "wdm", "~> 0.1.0" if Gem.win_platform?

group :jekyll_plugins do
  gem "jekyll-feed", "~> 0.15"
  gem "jekyll-gist", "~> 1.5"
  gem "jekyll-paginate", "~> 1.1"
  gem "jekyll-redirect-from", "~> 0.16"
  gem "jekyll-sitemap", "~> 1.4"
  gem "hawkins", "~> 2.0"
end
