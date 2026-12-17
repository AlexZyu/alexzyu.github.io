/* ==========================================================================
   jQuery plugin settings and other scripts
   ========================================================================== */

$(document).ready(function(){
  // FitVids init
  $("#main").fitVids();

  // init sticky sidebar
  $(".sticky").Stickyfill();

  var lastWindowWidth = $(window).width();

  var stickySideBar = function(){
    var $followBtn = $(".author__urls-wrapper button");
    var show = $followBtn.length === 0 ? $(window).width() > 1024 : !$followBtn.is(":visible");
    if (show) {
      // fix
      Stickyfill.rebuild();
      Stickyfill.init();
      $(".author__urls").show();
      $followBtn.removeClass("open").attr("aria-expanded", "false");
    } else {
      // unfix
      Stickyfill.stop();
      $(".author__urls").hide();
      $followBtn.removeClass("open").attr("aria-expanded", "false");
    }
  };

  stickySideBar();

  $(window).resize(function(){
    var currentWidth = $(window).width();
    if (currentWidth !== lastWindowWidth) {
      lastWindowWidth = currentWidth;
      stickySideBar();
    }
  });

  // Follow menu drop down
  $(".author__urls-wrapper button").on("click", function() {
    var $btn = $(this);
    $(".author__urls").fadeToggle("fast", function() {
      var isVisible = $(this).is(":visible");
      $btn.attr("aria-expanded", String(isVisible));
    });
    $btn.toggleClass("open");
  });

  $(document).on("keydown", function(e) {
    if (e.key === "Escape" || e.keyCode === 27) {
      var $followBtn = $(".author__urls-wrapper button");
      if ($followBtn.is(":visible") && $followBtn.hasClass("open")) {
        $(".author__urls").fadeOut("fast");
        $followBtn.removeClass("open").attr("aria-expanded", "false").focus();
      }
    }
  });

  // init smooth scroll
  $("a").smoothScroll({offset: -20});

  // add lightbox class to all image links
  $("a[href$='.jpg'],a[href$='.jpeg'],a[href$='.JPG'],a[href$='.png'],a[href$='.gif']").addClass("image-popup");

  // Magnific-Popup options
  $(".image-popup").magnificPopup({
    type: 'image',
    tLoading: 'Loading image #%curr%...',
    gallery: {
      enabled: true,
      navigateByImgClick: true,
      preload: [0,1] // Will preload 0 - before current, and 1 after the current image
    },
    image: {
      tError: '<a href="%url%">Image #%curr%</a> could not be loaded.',
    },
    removalDelay: 500, // Delay in milliseconds before popup is removed
    mainClass: 'mfp-zoom-in',
    callbacks: {
      beforeOpen: function() {
        // just a hack that adds mfp-anim class to markup
        this.st.image.markup = this.st.image.markup.replace('mfp-figure', 'mfp-figure mfp-with-anim');
      }
    },
    closeOnContentClick: true,
    midClick: true // allow opening popup on middle mouse click. Always set it to true if you don't provide alternative source.
  });

});
