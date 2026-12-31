/* Optional visual enhancement. No game state, no quiz data, no network. */
(function(){
  "use strict";
  const categories=[
  "Året i overskrifter",
  "Sport 2026",
  "Tv og streaming",
  "Hvad kostede det?",
  "Musik 2026",
  "Kongehuset og kendte",
  "Film, bøger og teater",
  "Sociale medier og trends",
  "Christiansborg",
  "Danmark og verden",
  "Nye regler og love",
  "Penge og økonomi",
  "Vejr og natur",
  "Teknologi og hverdag",
  "Mad og drikke",
  "Kuriøse nyheder",
  "Hvem sagde det?",
  "Emoji-gåder",
  "Tættest på!",
  "Måned for måned"
];
  const norm=s=>String(s??"").trim().toLocaleLowerCase("da-DK");
  const map=new Map(categories.map((name,i)=>[norm(name),i]));
  window.galaCategoryArt=function(root){
    if(!root) return;
    const decorate=(el,name)=>{
      const i=map.get(norm(name));
      if(i==null){delete el.dataset.galaCat;el.style.removeProperty("--cat-x");el.style.removeProperty("--cat-y");return;}
      el.dataset.galaCat=String(i);
      el.style.setProperty("--cat-x", (i%4)*100/3+"%");
      el.style.setProperty("--cat-y", Math.floor(i/4)*25+"%");
    };
    root.querySelectorAll(".ch").forEach(el=>decorate(el,el.textContent));
    root.querySelectorAll(".qcard").forEach(el=>decorate(el,el.querySelector(".qmeta span")?.textContent));
  };
})();

