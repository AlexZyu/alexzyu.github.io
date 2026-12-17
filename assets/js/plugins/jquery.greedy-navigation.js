/*
* Greedy Navigation
*
* http://codepen.io/lukejacksonn/pen/PwmwWV
*
*/

(function($) {
  var $nav = $('#site-nav');
  var $btn = $('#site-nav button');
  var $vlinks = $('#site-nav .visible-links');
  var $hlinks = $('#site-nav .hidden-links');
  var $actions = $('#site-nav .greedy-nav__actions');

  if (!$nav.length || !$vlinks.length) {
    return;
  }

  var breaks = [];

  function getAvailableSpace(hasButton) {
    var langWidth = $actions.find('.masthead__language-switch').outerWidth(true) || 0;
    var btnWidth = hasButton ? ($btn.outerWidth(true) || 44) : 0;
    return $nav.width() - langWidth - btnWidth - 24;
  }

  function updateNav() {
    // Collapse overflowing items (always keep site title as the first item)
    while ($vlinks.children().length > 1 && $vlinks.width() > getAvailableSpace(!$btn.hasClass('hidden'))) {
      breaks.push($vlinks.width());
      $vlinks.children().last().prependTo($hlinks);
      if ($btn.hasClass('hidden')) {
        $btn.removeClass('hidden');
      }
    }

    // Restore hidden items when enough space becomes available
    while (breaks.length > 0 && getAvailableSpace(breaks.length > 1) > breaks[breaks.length - 1]) {
      $hlinks.children().first().appendTo($vlinks);
      breaks.pop();
    }

    // Hide the dropdown btn if hidden list is empty
    if (breaks.length < 1) {
      $btn.addClass('hidden').removeClass('close').attr('aria-expanded', 'false');
      $hlinks.addClass('hidden');
    }

    // Keep counter updated
    $btn.attr('count', breaks.length);
  }

  // Window listeners
  $(window).on('resize', function() {
    updateNav();
  });

  $btn.on('click', function(e) {
    e.stopPropagation();
    $hlinks.toggleClass('hidden');
    var isOpen = !$hlinks.hasClass('hidden');
    $(this).toggleClass('close', isOpen).attr('aria-expanded', String(isOpen));
  });

  $(document).on('click', function(e) {
    if (!$hlinks.hasClass('hidden') && !$(e.target).closest('#site-nav').length) {
      $hlinks.addClass('hidden');
      $btn.removeClass('close').attr('aria-expanded', 'false');
    }
  });

  $(document).on('keydown', function(e) {
    if ((e.key === 'Escape' || e.keyCode === 27) && !$hlinks.hasClass('hidden')) {
      $hlinks.addClass('hidden');
      $btn.removeClass('close').attr('aria-expanded', 'false').focus();
    }
  });

  updateNav();
})(jQuery);
