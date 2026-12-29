// Compare two known checklist photographs locally. This identifies a pose,
// never a finish, serial number, player, listing or purchase.
(function (root) {
  "use strict";
  const height = 128;
  function grayscale(image, makeCanvas) {
    if (!image || image.width < 80 || image.height < 100) return null;
    const width = Math.round(height * image.width / image.height);
    if (width < 60 || width > 180) return null;
    const ctx = makeCanvas(width,height).getContext("2d");
    ctx.drawImage(image,0,0,width,height);
    const data = ctx.getImageData(0,0,width,height).data;
    const raw = new Float32Array(width*height), pixels = new Float32Array(raw.length);
    for (let i=0; i<raw.length; i++)
      raw[i] = (data[4*i]*0.299 + data[4*i+1]*0.587 + data[4*i+2]*0.114) * data[4*i+3]/255;
    // Blur fine foil, compression and halftone noise.
    for (let i=width+1; i<raw.length-width-1; i++)
      pixels[i] = (raw[i-width-1]+raw[i-width]+raw[i-width+1]+raw[i-1]+raw[i]+raw[i+1]+raw[i+width-1]+raw[i+width]+raw[i+width+1])/9;
    return {pixels,width};
  }

  // Local 2024 Update pose descriptors, without seller photos or remote URLs.
  // Each 26-symbol record is a 7 x 9 grid index and 25 signed, normalized
  // contrast features quantized to six bits. Restore zero mean and unit norm.
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const features = {
    US144: "AppppqjcWYZdZgfZddpjbgcckiBkjkjjXXbeqeaadwifYigajahsCiiijiajllhZjpleZfdZaTlwhWDjjjjjlkijknjdhnebfXWtcZSVEjjjjjilmljclkmicXWbdVSXmoFiiiiijljkhgqfifRZaWWZqnobGjjjjoolhijqfYdgXSWagomXchHdaidZcbihbdbZeiYcggmivrqrIeZXblfeXghWfZdqbdkjrknletJZegedZgifaUisbagosjchkrnZKiheghkefXYsbcWXshfdirkcdqLdhghgbXYgiZVZmofegitbgulnMchccdVfgcWanlmdamtfcuigdnNiabdhhaXdippbeixhZciZrkciOZaYYdZefinbpojiXpmcgXomjlPTYVboafncpjgfgpiXeopkgfiiQXipbcjjoicgknjZinogZemhUTRrcdYZrhfflpibappgdhmhXZacSaWYjoeglgsZdsnicjmndZabcdTalnkbhjqdisjbekmmUclZaZXdUtmZdiqkfchVriciUilehaYchiVZppiiZpndjZoknichjkgYYXXYWmdgnpiZglnlidiijfchlTTSgjXionjcgmocUdmgVTdllhdWkjiiYpkdapqaZimhYYXXnjfcZlmligZbfqqfcjmmgZXXYaebalekicrpaplafjklagjXYaXgdjaXpeqjerbWlgdhbihfhXVihhVbvihhkuihciqprljlmmlgeeehjfWYcaXVXfdnkhlliihlnbcckmUXZlkTWioeecmkaTcnmjiWlkkjUkilimjXYfflaVSTollhbnomgelolgfccgdhgYVWXbhfbqdiecpqiegnpfdhmohVXZWfdlXWocmlingknnlgjmieiWVjeeTbofemloeeqpmdenggcejmiefjjgacfdaabnbaZiucbevrkZbdkmVYbmkVYmnfWinmlfnjjllTkjkiXkjlhojTRclkkegdfjjlmkmjeXomhbePTcbfkgieolmnfgnhaWrteYfkqbafllgdmaYjcjieoYoqsociooidgjbagTbdijbbbgptspbcrniackbeZchfjXceclZcqaZYamaZYlobZgqmcZooldgmljrSWnmiVlklljmihinjihcihcVVsnmfcgjlkhjhgjmmhfahmZRTUmtacfeiihjgnknmhdXknkaNYnlcueeighkhtlfneghgphWZYqlWXYvihmhjvhknukhhgjZbaaZXaZbcwogjdipoydihhmchYZZbhXcZdgxbYiqmcapmlaglkfYmkdXhojXWyppmllpmmjdmkdZakbYZZhYZZZznlnqrnhekqcabbpZabbhaaaac0kmnkgZjnlfWbnmhXXimiVWZlk1phegfqlZcbqnaacoobZcZoiab2pnnlnbfdeeWdcmgTbeispXdch3ghkfoXaafnceYjmYqbmpXcalp4blonccsobYlskYYjieacidgda5ysddeucccdnbccddgfcckfjdb6degh7cdffndedfiedcfgmcceg7berrmbbkrnabcnoZbbflZacdg8spfegnqhdfXolffTbihfWXcii9Yddjgabdglkbegdifkwzajebc-efZhkYldjleaZhlstqfjWZYcj",
    US150: "AXfmxdabgifXUnnicegigbnmheBishmichirZshmjVeffeXhdcbWCpmicbskdectcbaclfYekibbYrDfcbbbdedbpZacimbhilgcbvquEabZZYcbkaZecoegcfmjhtlptlFZaaabfabdbogjjgtkcehsvjbgGaZbbkgbbcfspiqmZrdlgkjeXYHWSjoleiplgcsrhgZadhhcfackImgmiZjfddXidedaeceerYairyJpcYYZfbacmfdabldjnhghsuobKWXXeebdjjeZbnlnncghnthZhrLVXhYcdbffakgiphcdnpoVioooMiZcdZheXVcjmedYokohaomnsdNgidihbddcaiiaaauhhgbuyddeOYimgdZbadkgocgifqhZwWbifoPeabbaaZedqZdcnsbckomecispQYZXadXhjZZbkojWgkkkriolloRZXdeehUZZkmfTfimmqlnjpkhhSaYfngUXllnQdklhohqhghegfjTjfdeOlildUkifsaneiohfegmaUihYZZpfddanudceoshcammfeYVgqffocieXlWajhmXiatlVgdhnWYdemqUUiqldedmmZkhhdWgjnjXbhmjXgmijuakigbaeaXUkgfmrYlgZfiknrjkficcgdRaZchqscZZceokhqhoikfahfjXValireSiZalgevdkfjomhcghQdfefaWafplbmscbblrhbYldZbXjhfbcjtmgbcWbfmhWgYjmVffiiZlkheZnhnvdcldjjWhokgdjiokibdggljmMWeZjhcWjhfifkhhmsdfdjpcNdiofgaXcghdjXehrtkecnpXgdloXggediklgadlkukalfjWodbnYjfShmjlkcijlnlghnnjjdbUXldVUXingdeannmigppkidaVbgrWXciZjcgjihfqmppenknpYagZaXaZaakijjpmqlnhjmmjYeeXZSdWbccjljjhlqgefkodTginVSehjZYmjlmdnrkfalnTfcjkTeahfdmodmkZnrlgkijYofbmZhhTiincYojhZTollslisieYcohabdohafenbWZYpsmlloaYhqtebfiZeafjeYXageqktsprggmgiegfggefWaaebZXZrrlkfjidkZlbjektXYZieYYberseYlmqdYknmdfqmqaabXdabkcitgmmbjjkjnmmjmifWVcaQabgkluoemibmpohcnhjdZhYVbbkokaVvwkhglulcleneacaXffcgjbXccwibnmdiaejfXYannafhskUadnpxgidfbfgZZbgXYYappknirtnfcyedakqZbaihYaedshhdjuddclszZgmlnbZdRebanklafqngXjmnf0jkleaTRccZfjlqnnkeimimcce1odedchebaXsunZWjnkabghjck2figbddaZegmcVcehekpdodxsb3aafpmZgerkWbeioofYijomXbd4iYcabjrhognjgVYhiZcdijZvk5beceqgjelrcYbinbbchjZzbhd6bbqpnckrngVilofVhfibccbab7krmmpnlflmjmcbfegWafZXWab8rspYYkokYbfeleqYfgchYddef9mZYbbcclseofvoWekecbckfih-dbcnttoacfqkYdgeiYYYmicfe",
    USC124: "AjpjkSokeeVnaccagieggacijvBjhbWWghXcahdeYbfjjmlintujCcWXYbaacnjcadoonlhlgsqeifDTUbYlchjakdmklkchflpZeeorEYafWYeakaRhkikfdkokkgnomoFcebgbkcWWZllfabolmkVpmpmgGjkgkgZbcdaifdbcukZaavrkfcHhZbabddgcgXbdlrgfllqeXkpuIZXYUYZaficbknoggimjminnomJYXXhgjhYeZnmbYWjlkfklnnqnKYgehfUdZinUVajnidkknpokjmLWbefXNjoglWjpilfknfhfjiiiMigcZQlhkcNlijmbjhknfiijljNjgZXZneZbYnofacpqifdppjbcOWcbgndVokpbXfntZfehmefdimPVgnnijhjimenpnmVhidaWeiUaQmkgUYhmlmmllnplifYXgdgVYcRaSejmmmkknpnkjlYZehkZXaZgScjnhlikmghgjikhVhjfiIXfijTmfkqViejpfhkfmkhehVPhiiZbUnqdYYoqfdbnokZamdhYbnigYaVaahmsYcVelWehnnVihomfcienWflnmmOggUVeijbghlhjodeienXkkliigZQTedkadZiioolhhnocYogjjkObdbihbWchnpkfannbjkZjkmmiTcminNihlmgddihZlkZbakkhkijjkeajjlffkhhomibYNRbonkYanfgadoihabnsmmbbTabicVhknnffhmnljkgmlijUXfgaUWdjkkhlhjjimfhjgncQbimUQcjlecheeWfenolddnnScemoieenlTfjcXaflokibmiTdhnmXekmlRkigakllmoiijkamjcYZmlhRbmjaVhmmookolmlkjfYXclfVZZkbaXdiqpkhcpmlnhXXcclXYamjcXhhbjrmpenromYWjdeVYcbggaggdfkkfeiiocUbjnZRdlngbZoocehnnlbcnmTZdmmcbenkVUmiimijlkhmmiQZjmlShhllWjjhkmkemjfbYnZomfYcmmhViokeZqnkdVjkecXoslYbduhYbhqkefeqffgZjhZabpZYdmuYdktkidggelaahkZZchoqphkaafhkkfofdmqVbYjlXdUpkreVdnqigcrpcijmpYfhWVaejhgsdinlefokmphjljgZPRbgiZehktlmfnjknojjkifZWZdbSThjlmcunrliZrnneYhgcgZbbdaaqpebZvurbmevfddajkZaZkecfhkaZhewhceeeeabefaZdkrajasrafensxggcnkYaXflXeWlipfboodebltybhggjXehVTZckmmZfnpnZjlnmzeffdfcLRdgljllnnmkghkkifg0hgeWPbhfcYnnqpgkjknbhjiib1fdagbhjfZXtqgfZprcdZmmeYk2hjbbdjZZggkcbhhhckdeda0vf3YcbkpZgZqpbefhpiaZeqrhacf4YdVijneaopacakreganmafbgp5VZlmpVilolXhklnUhgjjXffdf6nmqmlnnjgjkljeeeggWYZZdUV7roqqdjjmoWgifgecZaigcUafa8qoaaUmoZYZijfTmhlikmhieee9bZZbceXjgZcZspdjorrahfjlh-adcdrncYcnrjcbfqoXXhllcee",
    USC174: "AnbrbblctgaidkmbfdaocdbZraBhaZbelbYdrkaajpfcbpqbhZppCWXgkeUfnmgVkllhbnmliblmiWDnfiddqngcbonfYXpmiefpeVXbEihecWhdcgbfYYjrkihosWZgopFcXUefaechZWoqdainpmdinmkkGbilqXmddhWrbfZYpmcaYnmiflHjfipdgdaxdecauabfdpZagbkhIhZZkoddaopZfXonZeZnlYfcnmJVnmlhcnnmeZlmcTbkjZVekljeKpnkfZrpedipbYYdlaaZbolgfZLlgbntggnqrZegllZdbYZifZbZMcprhdmopnjgkjjjZYYZZaZXdhNuegaarsgdellljkabbeZailaYOigfzbbjeodejfspbdafgZcZbiPagYomYdbnmZjdnnXcdnnYZfnmQXmlVPbkkcWdmljgelljjfkkjkRmVWXdkdXXWnligbmlmkjlmlkiSagefhabYXXmjedaqonlbqojoZTfghhiZZZaZfeZhkmkYhrjlXnwUhhijgabceabkjaZbmpaaauwjkVfigrrcfbdfabcckdbfckeclc1WZjennXZdnmYZfnmZXgnmbZmojXSllgcRkjefVkhghdlgkjsfbqeYoifcUkijeZjljeUkqjeVnpicZZmkhdYnlijYnmgkVmlfcVmlgWWaieYeghkXgrhhXlsecZoqdZZnfbZfeYYZlobbZqqhfcqqkcejhmacbcccfdcecgdchcrcbfmubbiutdVWdkkXVflkaZmlcYkmlkhmmlkeakihikkjmjpdTaXnmdSXmljgfflnliZptlhbZZefZZReeanijljgnmhiVnlfaXmkfWXlkjaXnokdbhjgZovedbrpeabndkbefZlcjbYiastjedqpmcfhfnagaZiZhYYhbjaYcbnYYaknYYinlYinlkconllkRXmkURllkijkjkjlgfgjlhheclneQRUlkicdlljjgfikjlhbekmmRQbcYhcefckhhihkkmmihmnolnjgfVWikgbXmmibcookZcppmaaoiadpeodgdYoeqdaqcobbsbhaapnjgucjaZobscbmfqbbeggaaZhqQTkkiRjmjiZnliijlihhkihgZrnkjllmjihjljiheihieUhfUSRslmmlkijlmnjifjmjeVXjWYVVatjiiihjkkkicikkjRXjlkRSdlkujkgZbmliWZmmkZXmmldVjmliWvnfpecobjcbrcfaasgdaasmcaaw0gfolrddekgbbaicbbaibbcgoxeomjkmljjilkjfXljeUYkiWTYyqppojoomgbohabaeaddZZZedZzsqinvnhabpaeaadedacegcafg0ckmnmYalnnYYenmYaalnZcccn1mmkaWlmlfWhmljWYmljXVfmkb2ocdaaphcaaplbacqnabfqpceh3eaaZhbabZjacemvainfmeprem4qpofcqoeZdqmbZcngaZafcecZ54lfideellcccmiccbfdcmibbd6bjYaenhYimpdZqsfZcomYZejf7abfttaedntbgfdsdefchdcddb8gonlZZnomaZeonibWiliZWYgi9ojWWapmVYdqoeaenligdbikhg-WZbeiWdgYjdgiZYmiktnpmhmk"
  };
  function reference(cardNumber) {
    const code = String(cardNumber || "").trim().toUpperCase();
    const data = features[code];
    if (typeof data !== "string") return null;
    const patches = [];
    for (let i=0;i<data.length;i+=26) {
      const index=alphabet.indexOf(data[i]), a=new Float32Array(25);
      let sum=0;
      for (let j=0;j<25;j++) { a[j]=alphabet.indexOf(data[i+1+j])-32; sum+=a[j]; }
      for (let j=0;j<25;j++) a[j]-=sum/25;
      const norm=Math.hypot(...a);
      for (let j=0;j<25;j++) a[j]/=norm;
      patches.push({x:(index%7)*7-21,y:Math.floor(index/7)*7-28,a});
    }
    return {cardNumber:code,patches};
  }

  // Local normalized cross-correlation. Each central patch has its own
  // brightness and contrast so a change in lighting doesn't dominate.
  function extract(ref) {
    const patches = [], rw = ref.width;
    for (let y=-28; y<=28; y+=7) for (let x=-21; x<=21; x+=7) {
      const a = new Float32Array(25);
      let sum=0, energy=0, i=0;
      for (let v=-6; v<=6; v+=3) for (let u=-6; u<=6; u+=3) {
        const p = ref.pixels[(height/2+y+v)*rw+Math.round(rw/2)+x+u];
        a[i++]=p; sum+=p; energy+=p*p;
      }
      const norm = Math.sqrt(Math.max(0,energy-sum*sum/25));
      if (norm < 40) continue;
      for (let j=0; j<a.length; j++) a[j]=(a[j]-sum/25)/norm;
      patches.push({x,y,a});
    }
    return patches;
  }
  function score(image, ref) {
    const patches = ref.patches || extract(ref);
    const w = image.width, pixels = image.pixels;
    if (patches.length<25) return null;
    // One alignment must explain the entire picture. Never search separately
    // for individual patches, which would also match unrelated cards.
    let best=0, scale=1, dx=0, dy=0;
    function align(s,cx,cy,span,step,angle=0) {
      const offsets = [];
      for (let v=-6; v<=6; v+=3) for (let u=-6; u<=6; u+=3)
        offsets.push(Math.round(v*s)*w+Math.round(u*s));
      const cos = Math.cos(angle)*s, sin = Math.sin(angle)*s;
      const mapped = patches.map(p=>({a:p.a,x:Math.round(w/2+p.x*cos-p.y*sin),y:Math.round(height/2+p.y*cos+p.x*sin)}));
      const margin = Math.round(6*s)+1;
      for (let y=cy-span;y<=cy+span;y+=step) for (let x=cx-span;x<=cx+span;x+=step) {
        let total = 0;
        for (const patch of mapped) {
          const px = x+patch.x, py = y+patch.y;
          if (px<margin || px>=w-margin || py<margin || py>=height-margin) continue;
          const start = py*w+px;
          let sum=0, energy=0, dot=0;
          for (let i=0;i<25;i++) {
            const p=pixels[start+offsets[i]];
            sum+=p; energy+=p*p; dot+=p*patch.a[i];
          }
          total+=dot/Math.sqrt(Math.max(1600,energy-sum*sum/25));
        }
        const similarity = total/patches.length;
        if (similarity > best) { best=similarity; scale=s; dx=x; dy=y; }
      }
    }
    for (let s=0.48;s<=1.95;s*=1.1) align(s,0,0,21,3);
    const cx=dx,cy=dy,base=scale;
    for (let i=-3;i<=3;i++) {
      for (const angle of [0,-0.045,0.045,-0.09,0.09]) align(base*(1+i*.02),cx,cy,2,1,angle);
    }
    return best;
  }
  function compare(image,ref1,ref2,makeCanvas) {
    try {
      const input=grayscale(image,makeCanvas);
      const [a,b]=[ref1,ref2].map(ref=>ref && ref.patches ? ref : grayscale(ref,makeCanvas));
      if (!input || !a || !b) return null;
      const first=score(input,a),second=score(input,b);
      // Abstain on low texture, a weak match, or two comparable matches.
      if (first===null || second===null || Math.max(first,second)<0.53 || Math.abs(first-second)<0.20) return null;
      return first>second ? 0 : 1;
    } catch (_) { return null; }
  }
  if (typeof module !== "undefined" && module.exports) module.exports = {compare,reference};
  else root.TBFront = {compare,reference};
})(typeof window !== "undefined" ? window : globalThis);
