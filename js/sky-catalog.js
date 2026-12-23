/**
 * 霞光（Afterglow）内置天文星表与星云星座数据模块
 * 坐标采用 J2000 赤道坐标系：ra（赤经，小时 0~24），dec（赤纬，度 -90~+90）
 * 纯本地静态数据，零外部网络与构建依赖，兼容浏览器与 Node.js。
 */
(function (root) {
  'use strict';

  // [id, 中文名, 英文/拜耳名, ra(小时), dec(度), 视星等mag, B-V色指数]
  const RAW_STARS = [
    // 小熊座 UMi
    ['polaris', '北极星', 'Polaris', 2.5303, 89.2641, 1.98, 0.60],
    ['kochab', '帝星', 'Kochab', 14.8451, 74.1555, 2.08, 1.47],
    ['pherkad', '太子', 'Pherkad', 15.3455, 71.8340, 3.05, 0.05],
    ['yildun', '勾陈二', 'Yildun', 17.5369, 86.5863, 4.35, 0.02],
    ['umi_eps', '勾陈三', 'ε UMi', 16.7662, 82.0373, 4.23, 0.89],
    ['umi_zet', '勾陈四', 'ζ UMi', 15.7346, 77.7945, 4.32, 0.04],
    ['umi_eta', '勾陈增', 'η UMi', 16.2918, 75.7553, 4.95, 0.37],

    // 大熊座 UMa（北斗七星）
    ['dubhe', '天枢', 'Dubhe', 11.0621, 61.7510, 1.79, 1.07],
    ['merak', '天璇', 'Merak', 11.0307, 56.3824, 2.37, -0.02],
    ['phecda', '天玑', 'Phecda', 11.8972, 53.6948, 2.44, 0.00],
    ['megrez', '天权', 'Megrez', 12.2570, 57.0326, 3.31, 0.08],
    ['alioth', '玉衡', 'Alioth', 12.9005, 55.9598, 1.77, -0.02],
    ['mizar', '开阳', 'Mizar', 13.3987, 54.9254, 2.27, 0.02],
    ['alkaid', '摇光', 'Alkaid', 13.7923, 49.3133, 1.86, -0.19],

    // 仙后座 Cas
    ['caph', '王良一', 'Caph', 0.1529, 59.1498, 2.27, 0.34],
    ['schedar', '王良四', 'Schedar', 0.6751, 56.5373, 2.23, 1.17],
    ['gamma_cas', '策星', 'γ Cas', 0.9451, 60.7167, 2.47, -0.15],
    ['ruchbah', '阁道三', 'Ruchbah', 1.4303, 60.2353, 2.68, 0.13],
    ['segin', '阁道二', 'Segin', 1.9066, 63.6701, 3.38, -0.15],

    // 猎户座 Ori
    ['betelgeuse', '参宿四', 'Betelgeuse', 5.9195, 7.4071, 0.50, 1.85],
    ['rigel', '参宿七', 'Rigel', 5.2423, -8.2016, 0.13, -0.03],
    ['bellatrix', '参宿五', 'Bellatrix', 5.4189, 6.3497, 1.64, -0.22],
    ['alnilam', '参宿二', 'Alnilam', 5.6036, -1.2019, 1.69, -0.19],
    ['alnitak', '参宿一', 'Alnitak', 5.6793, -1.9426, 1.77, -0.21],
    ['mintaka', '参宿三', 'Mintaka', 5.5334, -0.2991, 2.23, -0.22],
    ['saiph', '参宿六', 'Saiph', 5.7959, -9.6696, 2.09, -0.17],
    ['meissa', '觜宿一', 'Meissa', 5.5856, 9.9342, 3.39, -0.18],

    // 大犬座 CMa
    ['sirius', '天狼星', 'Sirius', 6.7525, -16.7161, -1.46, 0.00],
    ['adhara', '弧矢七', 'Adhara', 6.9771, -28.9721, 1.50, -0.21],
    ['wezen', '弧矢一', 'Wezen', 7.1399, -26.3932, 1.84, 0.68],
    ['mirzam', '军市一', 'Mirzam', 6.3783, -17.9559, 1.98, -0.23],
    ['aludra', '弧矢二', 'Aludra', 7.4016, -29.3031, 2.45, -0.08],

    // 小犬座 CMi
    ['procyon', '南河三', 'Procyon', 7.6550, 5.2250, 0.34, 0.42],
    ['gomeisa', '南河二', 'Gomeisa', 7.4525, 8.2893, 2.89, -0.09],

    // 双子座 Gem
    ['pollux', '北河三', 'Pollux', 7.7553, 28.0262, 1.14, 1.00],
    ['castor', '北河二', 'Castor', 7.5767, 31.8883, 1.58, 0.03],
    ['alhena', '井宿三', 'Alhena', 6.6285, 16.3993, 1.93, 0.00],
    ['wasat', '天樽二', 'Wasat', 7.3355, 21.9823, 3.53, 0.34],
    ['mebsuta', '井宿五', 'Mebsuta', 6.7322, 25.1311, 3.06, 1.40],
    ['tejat', '井宿一', 'Tejat', 6.3827, 22.5136, 2.88, 1.64],

    // 金牛座 Tau
    ['aldebaran', '毕宿五', 'Aldebaran', 4.5987, 16.5093, 0.85, 1.54],
    ['elnath', '五车五', 'Elnath', 5.4382, 28.6075, 1.65, -0.13],
    ['alcyone', '昴宿六', 'Alcyone', 3.7914, 24.1051, 2.87, -0.09],
    ['tianguan', '天关', 'ζ Tau', 5.6274, 21.1425, 3.00, -0.19],
    ['ain', '毕宿一', 'Ain', 4.4769, 19.1804, 3.53, 1.01],
    ['hyadum1', '毕宿四', 'γ Tau', 4.3299, 15.6276, 3.65, 0.99],

    // 御夫座 Aur
    ['capella', '五车二', 'Capella', 5.2782, 45.9980, 0.08, 0.80],
    ['menkalinan', '五车三', 'Menkalinan', 5.9921, 44.9474, 1.90, 0.03],
    ['mahasim', '五车四', 'θ Aur', 5.9951, 37.2126, 2.65, -0.08],
    ['hassaleh', '五车一', 'ι Aur', 4.9499, 33.1661, 2.69, 1.53],

    // 天鹅座 Cyg
    ['deneb', '天津四', 'Deneb', 20.6905, 45.2803, 1.25, 0.09],
    ['sadr', '天津一', 'Sadr', 20.3705, 40.2567, 2.23, 0.67],
    ['gienah_cyg', '天津九', 'ε Cyg', 20.7702, 33.9703, 2.48, 1.03],
    ['delta_cyg', '天津二', 'δ Cyg', 19.7496, 45.1308, 2.87, -0.03],
    ['albireo', '辇道增七', 'Albireo', 19.5120, 27.9597, 3.05, 1.13],

    // 天琴座 Lyr
    ['vega', '织女星', 'Vega', 18.6156, 38.7837, 0.03, 0.00],
    ['sheliak', '渐台二', 'Sheliak', 18.8347, 33.3627, 3.52, 0.00],
    ['sulafat', '渐台三', 'Sulafat', 18.9824, 32.6896, 3.25, -0.05],
    ['lyr_eps', '织女二', 'ε Lyr', 18.7386, 39.6702, 4.67, 0.16],
    ['lyr_zet', '织女三', 'ζ Lyr', 18.7462, 37.6051, 4.34, 0.19],

    // 天鹰座 Aql
    ['altair', '牛郎星', 'Altair', 19.8464, 8.8683, 0.77, 0.22],
    ['tarazed', '河鼓三', 'Tarazed', 19.7710, 10.6133, 2.72, 1.52],
    ['alshain', '河鼓一', 'Alshain', 19.9219, 6.4068, 3.71, 0.86],
    ['aql_zet', '吴越', 'ζ Aql', 19.0902, 13.8635, 2.99, 0.01],
    ['aql_the', '天桴一', 'θ Aql', 20.1884, -0.8215, 3.24, -0.07],
    ['aql_lam', '天弁七', 'λ Aql', 19.1041, -4.8826, 3.43, -0.09],

    // 天蝎座 Sco
    ['antares', '心宿二', 'Antares', 16.4901, -26.4320, 0.96, 1.83],
    ['shaula', '尾宿八', 'Shaula', 17.5601, -37.1038, 1.63, -0.22],
    ['sargas', '尾宿五', 'Sargas', 17.6220, -42.9978, 1.86, 0.40],
    ['dschubba', '房宿三', 'Dschubba', 16.0056, -22.6217, 2.29, -0.12],
    ['acrab', '房宿四', 'Acrab', 16.0906, -19.8055, 2.62, -0.07],
    ['pi_sco', '房宿一', 'π Sco', 15.9809, -26.1141, 2.89, -0.19],
    ['tau_sco', '心宿三', 'τ Sco', 16.5981, -28.2160, 2.82, -0.25],
    ['eps_sco', '尾宿二', 'ε Sco', 16.8361, -34.2932, 2.29, 1.15],
    ['zeta_sco', '尾宿三', 'ζ Sco', 16.9000, -42.3612, 3.62, 1.36],
    ['eta_sco', '尾宿四', 'η Sco', 17.2026, -43.2391, 3.33, 0.41],
    ['kappa_sco', '尾宿七', 'κ Sco', 17.7082, -39.0300, 2.41, -0.22],

    // 人马座 Sgr（茶壶）
    ['kaus_australis', '箕宿三', 'Kaus Australis', 18.4029, -34.3846, 1.85, -0.03],
    ['nunki', '斗宿四', 'Nunki', 18.9211, -26.2967, 2.05, -0.22],
    ['ascella', '斗宿六', 'Ascella', 19.0435, -29.8801, 2.60, 0.08],
    ['kaus_media', '箕宿二', 'Kaus Media', 18.3499, -29.8281, 2.70, 1.38],
    ['kaus_borealis', '斗宿二', 'Kaus Borealis', 18.4666, -25.4217, 2.82, 1.04],
    ['alnasl', '箕宿一', 'Alnasl', 18.0968, -30.4241, 2.98, 1.00],
    ['phi_sgr', '斗宿一', 'φ Sgr', 18.7609, -26.9908, 3.17, -0.11],
    ['tau_sgr', '斗宿五', 'τ Sgr', 19.1157, -27.6704, 3.32, 1.19],

    // 狮子座 Leo
    ['regulus', '轩辕十四', 'Regulus', 10.1395, 11.9672, 1.35, -0.11],
    ['denebola', '五帝座一', 'Denebola', 11.8177, 14.5721, 2.14, 0.09],
    ['algieba', '轩辕十二', 'Algieba', 10.3329, 19.8415, 2.01, 1.15],
    ['zosma', '西上相', 'Zosma', 11.2351, 20.5237, 2.56, 0.12],
    ['chertan', '西次相', 'θ Leo', 11.2373, 15.4296, 3.33, -0.01],
    ['adhafar', '轩辕十一', 'ζ Leo', 10.2782, 23.4173, 3.44, 0.31],
    ['eta_leo', '轩辕十三', 'η Leo', 10.1222, 16.7627, 3.48, -0.03],
    ['rasalas', '轩辕九', 'μ Leo', 9.8794, 26.0070, 3.88, 1.22],
    ['eps_leo', '轩辕九东', 'ε Leo', 9.7642, 23.7743, 2.98, 0.81],

    // 牧夫座 Boo
    ['arcturus', '大角星', 'Arcturus', 14.2610, 19.1824, -0.05, 1.23],
    ['izar', '梗河一', 'Izar', 14.7498, 27.0742, 2.35, 0.97],
    ['muphrid', '右摄提一', 'Muphrid', 13.9114, 18.3977, 2.68, 0.58],
    ['seginus', '招摇', 'γ Boo', 14.5346, 38.3083, 3.04, 0.19],
    ['nekkar', '七公增', 'β Boo', 15.0323, 40.3906, 3.49, 0.97],
    ['delta_boo', '七公七', 'δ Boo', 15.2586, 33.3148, 3.47, 0.95],

    // 室女座 Vir
    ['spica', '角宿一', 'Spica', 13.4199, -11.1613, 0.98, -0.23],
    ['porrima', '东上相', 'γ Vir', 12.6943, -1.4494, 2.74, 0.36],
    ['vindemiatrix', '东次将', 'ε Vir', 13.0363, 10.9591, 2.85, 0.94],
    ['heze', '角宿二', 'ζ Vir', 13.5782, -0.5958, 3.38, 0.11],
    ['auva', '东次相', 'δ Vir', 12.9267, 3.3975, 3.38, 1.58],

    // 飞马座 Peg & 仙女座 And
    ['markab', '室宿一', 'Markab', 23.0793, 15.2053, 2.49, -0.04],
    ['scheat', '室宿二', 'Scheat', 23.0629, 28.0828, 2.44, 1.67],
    ['algenib', '壁宿一', 'Algenib', 0.2206, 15.1836, 2.83, -0.23],
    ['enif', '危宿三', 'Enif', 21.7364, 9.8750, 2.38, 1.52],
    ['alpheratz', '壁宿二', 'Alpheratz', 0.1398, 29.0904, 2.07, -0.11],
    ['mirach', '奎宿九', 'Mirach', 1.1622, 35.6206, 2.07, 1.58],
    ['almach', '天大将军一', 'Almach', 2.0650, 42.3297, 2.10, 1.37],

    // 英仙座 Per
    ['mirfak', '天船三', 'Mirfak', 3.4054, 49.8612, 1.79, 0.48],
    ['algol', '大陵五', 'Algol', 3.1361, 40.9556, 2.12, -0.05],
    ['delta_per', '天船五', 'δ Per', 3.7154, 47.7875, 3.01, -0.13],
    ['eps_per', '卷舌二', 'ε Per', 3.9643, 40.0102, 2.89, -0.18],
    ['zet_per', '卷舌四', 'ζ Per', 3.9024, 31.8836, 2.85, 0.12],
    ['gamma_per', '天船二', 'γ Per', 3.0799, 53.5064, 2.91, 0.70],

    // 南天亮星与南十字 Cru
    ['canopus', '老人星', 'Canopus', 6.3992, -52.6957, -0.74, 0.15],
    ['rigil_kent', '南门二', 'Alpha Centauri', 14.6601, -60.8339, -0.27, 0.71],
    ['hadar', '马腹一', 'Hadar', 14.0637, -60.3730, 0.61, -0.23],
    ['achernar', '水委一', 'Achernar', 1.6286, -57.2368, 0.46, -0.16],
    ['fomalhaut', '北落师门', 'Fomalhaut', 22.9608, -29.6222, 1.16, 0.09],
    ['acrux', '十字架二', 'Acrux', 12.4433, -63.0991, 0.77, -0.24],
    ['mimosa', '十字架三', 'Mimosa', 12.7953, -59.6888, 1.25, -0.23],
    ['gacrux', '十字架一', 'Gacrux', 12.5194, -57.1132, 1.63, 1.59],
    ['imai', '十字架四', 'δ Cru', 12.2524, -58.7489, 2.79, -0.23],
  ];

  const STARS = RAW_STARS.map((s) => ({
    id: s[0],
    name: s[1],
    en: s[2],
    ra: s[3],
    dec: s[4],
    mag: s[5],
    bv: s[6],
  }));

  const STAR_MAP = {};
  for (let i = 0; i < STARS.length; i++) {
    STAR_MAP[STARS[i].id] = STARS[i];
  }

  // 主要星座连线定义
  const CONSTELLATIONS = [
    {
      id: 'UMa', name: '大熊座', en: 'Ursa Major',
      lines: [
        ['dubhe', 'merak'], ['merak', 'phecda'], ['phecda', 'megrez'],
        ['megrez', 'dubhe'], ['megrez', 'alioth'], ['alioth', 'mizar'], ['mizar', 'alkaid'],
      ],
    },
    {
      id: 'UMi', name: '小熊座', en: 'Ursa Minor',
      lines: [
        ['polaris', 'yildun'], ['yildun', 'umi_eps'], ['umi_eps', 'umi_zet'],
        ['umi_zet', 'kochab'], ['kochab', 'pherkad'], ['pherkad', 'umi_eta'], ['umi_eta', 'umi_zet'],
      ],
    },
    {
      id: 'Cas', name: '仙后座', en: 'Cassiopeia',
      lines: [
        ['caph', 'schedar'], ['schedar', 'gamma_cas'], ['gamma_cas', 'ruchbah'], ['ruchbah', 'segin'],
      ],
    },
    {
      id: 'Ori', name: '猎户座', en: 'Orion',
      lines: [
        ['meissa', 'betelgeuse'], ['meissa', 'bellatrix'], ['betelgeuse', 'bellatrix'],
        ['betelgeuse', 'alnitak'], ['bellatrix', 'mintaka'],
        ['mintaka', 'alnilam'], ['alnilam', 'alnitak'],
        ['mintaka', 'rigel'], ['alnitak', 'saiph'], ['rigel', 'saiph'],
      ],
    },
    {
      id: 'CMa', name: '大犬座', en: 'Canis Major',
      lines: [
        ['mirzam', 'sirius'], ['sirius', 'wezen'], ['wezen', 'adhara'], ['wezen', 'aludra'],
      ],
    },
    {
      id: 'CMi', name: '小犬座', en: 'Canis Minor',
      lines: [['procyon', 'gomeisa']],
    },
    {
      id: 'Gem', name: '双子座', en: 'Gemini',
      lines: [
        ['castor', 'pollux'], ['castor', 'mebsuta'], ['mebsuta', 'tejat'],
        ['pollux', 'wasat'], ['wasat', 'alhena'],
      ],
    },
    {
      id: 'Tau', name: '金牛座', en: 'Taurus',
      lines: [
        ['elnath', 'ain'], ['ain', 'hyadum1'], ['hyadum1', 'aldebaran'],
        ['aldebaran', 'tianguan'], ['ain', 'alcyone'],
      ],
    },
    {
      id: 'Aur', name: '御夫座', en: 'Auriga',
      lines: [
        ['capella', 'menkalinan'], ['menkalinan', 'mahasim'], ['mahasim', 'elnath'],
        ['elnath', 'hassaleh'], ['hassaleh', 'capella'],
      ],
    },
    {
      id: 'Cyg', name: '天鹅座', en: 'Cygnus',
      lines: [
        ['deneb', 'sadr'], ['sadr', 'albireo'], ['delta_cyg', 'sadr'], ['sadr', 'gienah_cyg'],
      ],
    },
    {
      id: 'Lyr', name: '天琴座', en: 'Lyra',
      lines: [
        ['vega', 'lyr_eps'], ['vega', 'lyr_zet'], ['lyr_zet', 'sheliak'],
        ['sheliak', 'sulafat'], ['sulafat', 'lyr_zet'],
      ],
    },
    {
      id: 'Aql', name: '天鹰座', en: 'Aquila',
      lines: [
        ['tarazed', 'altair'], ['altair', 'alshain'], ['altair', 'aql_zet'],
        ['alshain', 'aql_the'], ['altair', 'aql_lam'],
      ],
    },
    {
      id: 'Sco', name: '天蝎座', en: 'Scorpius',
      lines: [
        ['acrab', 'dschubba'], ['dschubba', 'pi_sco'], ['dschubba', 'antares'],
        ['antares', 'tau_sco'], ['tau_sco', 'eps_sco'], ['eps_sco', 'zeta_sco'],
        ['zeta_sco', 'eta_sco'], ['eta_sco', 'sargas'], ['sargas', 'kappa_sco'], ['kappa_sco', 'shaula'],
      ],
    },
    {
      id: 'Sgr', name: '人马座', en: 'Sagittarius',
      lines: [
        ['alnasl', 'kaus_media'], ['kaus_media', 'kaus_borealis'], ['kaus_borealis', 'phi_sgr'],
        ['phi_sgr', 'nunki'], ['nunki', 'tau_sgr'], ['tau_sgr', 'ascella'],
        ['ascella', 'phi_sgr'], ['phi_sgr', 'kaus_media'], ['kaus_media', 'kaus_australis'],
        ['kaus_australis', 'ascella'], ['kaus_australis', 'alnasl'],
      ],
    },
    {
      id: 'Leo', name: '狮子座', en: 'Leo',
      lines: [
        ['eps_leo', 'rasalas'], ['rasalas', 'adhafar'], ['adhafar', 'algieba'],
        ['algieba', 'eta_leo'], ['eta_leo', 'regulus'], ['algieba', 'zosma'],
        ['zosma', 'denebola'], ['denebola', 'chertan'], ['chertan', 'regulus'], ['zosma', 'chertan'],
      ],
    },
    {
      id: 'Boo', name: '牧夫座', en: 'Boötes',
      lines: [
        ['muphrid', 'arcturus'], ['arcturus', 'izar'], ['izar', 'delta_boo'],
        ['delta_boo', 'nekkar'], ['nekkar', 'seginus'], ['seginus', 'arcturus'],
      ],
    },
    {
      id: 'Vir', name: '室女座', en: 'Virgo',
      lines: [
        ['vindemiatrix', 'auva'], ['auva', 'porrima'], ['porrima', 'spica'],
        ['spica', 'heze'], ['heze', 'auva'],
      ],
    },
    {
      id: 'Peg', name: '飞马座', en: 'Pegasus',
      lines: [
        ['markab', 'scheat'], ['scheat', 'alpheratz'], ['alpheratz', 'algenib'],
        ['algenib', 'markab'], ['markab', 'enif'],
      ],
    },
    {
      id: 'And', name: '仙女座', en: 'Andromeda',
      lines: [['alpheratz', 'mirach'], ['mirach', 'almach']],
    },
    {
      id: 'Per', name: '英仙座', en: 'Perseus',
      lines: [
        ['gamma_per', 'mirfak'], ['mirfak', 'delta_per'], ['delta_per', 'eps_per'],
        ['eps_per', 'zet_per'], ['mirfak', 'algol'],
      ],
    },
    {
      id: 'Cru', name: '南十字座', en: 'Crux',
      lines: [['gacrux', 'acrux'], ['mimosa', 'imai']],
    },
  ];

  // 计算每个星座的标签几何中心（球面向量平均，避免跨 0h/24h 撕裂）
  CONSTELLATIONS.forEach((c) => {
    const seen = {};
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let cnt = 0;
    c.lines.forEach((pair) => {
      pair.forEach((id) => {
        if (seen[id] || !STAR_MAP[id]) return;
        seen[id] = true;
        const st = STAR_MAP[id];
        const raRad = (st.ra * 15 * Math.PI) / 180;
        const decRad = (st.dec * Math.PI) / 180;
        sx += Math.cos(decRad) * Math.cos(raRad);
        sy += Math.cos(decRad) * Math.sin(raRad);
        sz += Math.sin(decRad);
        cnt++;
      });
    });
    if (cnt > 0) {
      const r = Math.hypot(sx, sy, sz) || 1;
      let raDeg = (Math.atan2(sy, sx) * 180) / Math.PI;
      if (raDeg < 0) raDeg += 360;
      const decDeg = (Math.asin(sz / r) * 180) / Math.PI;
      c.centerRa = raDeg / 15;
      c.centerDec = decDeg;
    }
  });

  // 精选星云、星系与星团（DSO）
  const NEBULAE = [
    {
      id: 'sgr_a',
      code: '银心',
      name: '银河核心',
      type: 'galactic_core',
      typeLabel: '银河中心',
      constellation: '人马座',
      ra: 17.7611,
      dec: -29.0078,
      mag: 1.5,
      sizeDeg: 11.0,
      framingDeg: 38.0,
      color: 'rgba(255, 206, 148, 0.85)',
      secondaryColor: 'rgba(136, 168, 255, 0.35)',
      desc: '银河系最明亮稠密的中心尘埃带，春末至初秋最适合广角星空摄影。',
    },
    {
      id: 'm42',
      code: 'M42',
      name: '猎户座大星云',
      type: 'emission',
      typeLabel: '发射星云',
      constellation: '猎户座',
      ra: 5.5881,
      dec: -5.3911,
      mag: 4.0,
      sizeDeg: 3.2,
      framingDeg: 2.0,
      color: 'rgba(255, 118, 168, 0.88)',
      secondaryColor: 'rgba(130, 178, 255, 0.52)',
      desc: '冬季夜空最明亮的弥漫星云，位于猎户座佩剑中央，肉眼可见微弱云雾。',
    },
    {
      id: 'm31',
      code: 'M31',
      name: '仙女座大星系',
      type: 'galaxy',
      typeLabel: '旋涡星系',
      constellation: '仙女座',
      ra: 0.7122,
      dec: 41.2689,
      mag: 3.4,
      sizeDeg: 4.2,
      framingDeg: 3.2,
      color: 'rgba(255, 232, 186, 0.86)',
      secondaryColor: 'rgba(164, 198, 255, 0.44)',
      desc: '距地球约 254 万光年的本星系群最大星系，暗夜条件下肉眼可见纺锤状核心。',
    },
    {
      id: 'm8',
      code: 'M8',
      name: '礁湖星云',
      type: 'emission',
      typeLabel: '发射星云',
      constellation: '人马座',
      ra: 18.0603,
      dec: -24.3867,
      mag: 6.0,
      sizeDeg: 2.8,
      framingDeg: 1.8,
      color: 'rgba(255, 110, 140, 0.84)',
      secondaryColor: 'rgba(255, 186, 130, 0.42)',
      desc: '银心附近的巨型恒星形成区，夏季银河中经典的红粉色星云目标。',
    },
    {
      id: 'm20',
      code: 'M20',
      name: '三叶星云',
      type: 'emission',
      typeLabel: '发射/反射星云',
      constellation: '人马座',
      ra: 18.0431,
      dec: -23.0300,
      mag: 6.3,
      sizeDeg: 2.1,
      framingDeg: 1.2,
      color: 'rgba(244, 114, 160, 0.82)',
      secondaryColor: 'rgba(98, 176, 255, 0.65)',
      desc: '红蓝双色交织的复合星云，紧邻礁湖星云，是深空双目标同框圣地。',
    },
    {
      id: 'm16',
      code: 'M16',
      name: '鹰状星云',
      type: 'emission',
      typeLabel: '发射星云',
      constellation: '巨蛇座',
      ra: 18.3133,
      dec: -13.8067,
      mag: 6.0,
      sizeDeg: 2.2,
      framingDeg: 1.3,
      color: 'rgba(246, 128, 124, 0.80)',
      secondaryColor: 'rgba(255, 206, 140, 0.36)',
      desc: '著名的“创生之柱”所在地，位于夏季银河中段。',
    },
    {
      id: 'ngc7000',
      code: 'NGC 7000',
      name: '北美洲星云',
      type: 'emission',
      typeLabel: '发射星云',
      constellation: '天鹅座',
      ra: 20.9800,
      dec: 44.3300,
      mag: 4.0,
      sizeDeg: 3.6,
      framingDeg: 3.0,
      color: 'rgba(238, 102, 118, 0.82)',
      secondaryColor: 'rgba(182, 118, 220, 0.38)',
      desc: '紧邻天津四的广域 Hα 发射星云，轮廓酷似北美洲大陆。',
    },
    {
      id: 'ngc2237',
      code: 'NGC 2237',
      name: '玫瑰星云',
      type: 'emission',
      typeLabel: '发射星云',
      constellation: '麒麟座',
      ra: 6.5333,
      dec: 4.9500,
      mag: 9.0,
      sizeDeg: 2.8,
      framingDeg: 2.0,
      color: 'rgba(244, 96, 126, 0.84)',
      secondaryColor: 'rgba(255, 164, 180, 0.38)',
      desc: '位于冬季大三角内部的大型玫瑰状发射星云。',
    },
    {
      id: 'ic434',
      code: 'IC 434',
      name: '马头星云',
      type: 'emission',
      typeLabel: '暗星云/发射星云',
      constellation: '猎户座',
      ra: 5.6833,
      dec: -2.4583,
      mag: 6.8,
      sizeDeg: 2.0,
      framingDeg: 2.2,
      color: 'rgba(232, 92, 108, 0.80)',
      secondaryColor: 'rgba(92, 60, 88, 0.50)',
      desc: '位于参宿一南侧的经典暗星云剪影，映衬在红色电离氢辉光之前。',
    },
    {
      id: 'm45',
      code: 'M45',
      name: '昴星团',
      type: 'reflection',
      typeLabel: '疏散星团/反射星云',
      constellation: '金牛座',
      ra: 3.7900,
      dec: 24.1167,
      mag: 1.6,
      sizeDeg: 2.9,
      framingDeg: 2.5,
      color: 'rgba(126, 194, 255, 0.90)',
      secondaryColor: 'rgba(202, 232, 255, 0.55)',
      desc: '又称七姊妹星团，由炽热蓝白恒星与细腻蓝色反射星云包裹。',
    },
    {
      id: 'm1',
      code: 'M1',
      name: '蟹状星云',
      type: 'emission',
      typeLabel: '超新星遗迹',
      constellation: '金牛座',
      ra: 5.5755,
      dec: 22.0145,
      mag: 8.4,
      sizeDeg: 1.6,
      framingDeg: 0.55,
      color: 'rgba(120, 212, 236, 0.80)',
      secondaryColor: 'rgba(245, 134, 134, 0.48)',
      desc: '公元 1054 年宋代记录的超新星爆发遗迹，梅西耶星表第一号天体。',
    },
    {
      id: 'm57',
      code: 'M57',
      name: '环状星云',
      type: 'reflection',
      typeLabel: '行星状星云',
      constellation: '天琴座',
      ra: 18.8931,
      dec: 33.0292,
      mag: 8.8,
      sizeDeg: 1.5,
      framingDeg: 0.45,
      color: 'rgba(104, 224, 216, 0.84)',
      secondaryColor: 'rgba(245, 136, 118, 0.52)',
      desc: '位于天琴座底部两颗星之间的经典烟圈状行星状星云。',
    },
    {
      id: 'm33',
      code: 'M33',
      name: '三角座星系',
      type: 'galaxy',
      typeLabel: '旋涡星系',
      constellation: '三角座',
      ra: 1.5642,
      dec: 30.6600,
      mag: 5.7,
      sizeDeg: 2.5,
      framingDeg: 1.4,
      color: 'rgba(182, 208, 255, 0.76)',
      secondaryColor: 'rgba(255, 224, 186, 0.42)',
      desc: '正面朝向地球的宏伟旋涡星系，紧邻仙女座星系。',
    },
    {
      id: 'ngc3372',
      code: 'NGC 3372',
      name: '船底座大星云',
      type: 'emission',
      typeLabel: '发射星云',
      constellation: '船底座',
      ra: 10.7514,
      dec: -59.8678,
      mag: 1.0,
      sizeDeg: 3.6,
      framingDeg: 2.6,
      color: 'rgba(255, 124, 152, 0.86)',
      secondaryColor: 'rgba(255, 198, 136, 0.45)',
      desc: '南天最壮观的巨型恒星诞生区，低纬度及南半球可见。',
    },
  ];

  // 将银道坐标 (l, b=0) 转换为 J2000 赤道坐标，构建 3D 银河带中心脊线
  function galacticToEquatorial(lDeg, bDeg) {
    const RAD = Math.PI / 180;
    const DEG = 180 / Math.PI;
    const alphaG = 192.85948 * RAD;
    const deltaG = 27.12825 * RAD;
    const lNCP = 122.93192 * RAD;

    const l = lDeg * RAD;
    const b = bDeg * RAD;

    const sinDec =
      Math.sin(b) * Math.sin(deltaG) +
      Math.cos(b) * Math.cos(deltaG) * Math.cos(lNCP - l);
    const dec = Math.asin(Math.max(-1, Math.min(1, sinDec)));

    const y = Math.cos(b) * Math.sin(lNCP - l);
    const x =
      Math.sin(b) * Math.cos(deltaG) -
      Math.cos(b) * Math.sin(deltaG) * Math.cos(lNCP - l);
    let raDeg = (Math.atan2(y, x) + alphaG) * DEG;
    raDeg = ((raDeg % 360) + 360) % 360;

    return { ra: raDeg / 15, dec: dec * DEG };
  }

  // 生成多层次银河云带节点（主脊 + 侧翼星云团 + 暗尘埃裂隙，呈现真实摄影质感）
  const MILKY_WAY_NODES = [];
  (function buildMilkyWay() {
    let seed = 91827364;
    function rand() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    // 主银道带柔和云气（每 4° 一个主节点）
    for (let l = 0; l < 360; l += 4) {
      const distCore = Math.min(l, 360 - l);
      const coreWeight = Math.exp(-Math.pow(distCore / 56, 2));
      const cygWeight = Math.exp(-Math.pow(Math.min(Math.abs(l - 78), 360 - Math.abs(l - 78)) / 24, 2));
      const carinaWeight = Math.exp(-Math.pow(Math.min(Math.abs(l - 288), 360 - Math.abs(l - 288)) / 22, 2));
      const intensity = 0.20 + 0.72 * coreWeight + 0.24 * cygWeight + 0.22 * carinaWeight;
      const widthDeg = 9.5 + 11.5 * coreWeight + 3.5 * cygWeight;
      const eq = galacticToEquatorial(l, (rand() - 0.5) * 2.2);
      MILKY_WAY_NODES.push({
        l,
        ra: eq.ra,
        dec: eq.dec,
        intensity: Math.min(1, intensity),
        widthDeg,
        warm: coreWeight > 0.42,
        isDark: false,
      });

      // 侧翼细碎云团，打破机械圆点感
      if (l % 8 === 0) {
        const side = (rand() > 0.5 ? 1 : -1) * (3 + rand() * 7.5);
        const eqSide = galacticToEquatorial(l + (rand() - 0.5) * 3, side);
        MILKY_WAY_NODES.push({
          l,
          ra: eqSide.ra,
          dec: eqSide.dec,
          intensity: Math.min(0.85, intensity * (0.45 + rand() * 0.35)),
          widthDeg: 5.5 + rand() * 6.5,
          warm: coreWeight > 0.5 && rand() > 0.4,
          isDark: false,
        });
      }

      // 银心至天鹅座的大暗裂隙（Great Rift）暗尘埃带
      if ((l >= 335 || l <= 88) && l % 6 === 0) {
        const riftB = (rand() - 0.5) * 2.4 + 0.6;
        const eqRift = galacticToEquatorial(l, riftB);
        MILKY_WAY_NODES.push({
          l,
          ra: eqRift.ra,
          dec: eqRift.dec,
          intensity: 0.32 + 0.36 * coreWeight,
          widthDeg: 3.4 + rand() * 2.8,
          warm: false,
          isDark: true,
        });
      }
    }
  })();

  // 确定性伪随机生成 1450 颗背景微星（60% 沿银道面高斯分布，40% 全天球均匀分布）
  function generateFieldStars(count) {
    let seed = 20261223;
    function nextRand() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    const out = [];
    for (let i = 0; i < count; i++) {
      let ra;
      let dec;
      let mag;
      if (i % 5 < 3) {
        // 银道带高斯聚集
        const l = nextRand() * 360;
        const gauss = (nextRand() + nextRand() + nextRand() - 1.5) / 1.5;
        const b = gauss * 22;
        const eq = galacticToEquatorial(l, b);
        ra = eq.ra;
        dec = eq.dec;
        mag = 3.6 + Math.pow(nextRand(), 0.72) * 2.7;
      } else {
        ra = nextRand() * 24;
        dec = (Math.asin(nextRand() * 2 - 1) * 180) / Math.PI;
        mag = 3.7 + Math.pow(nextRand(), 0.75) * 2.5;
      }
      const bv = -0.2 + nextRand() * 1.55;
      out.push({ ra, dec, mag, bv });
    }
    return out;
  }

  const FIELD_STARS = generateFieldStars(1450);

  // 黄道圈参考节点（每 6° 一点，共 60 点）
  const ECLIPTIC_NODES = [];
  (function buildEcliptic() {
    const RAD = Math.PI / 180;
    const DEG = 180 / Math.PI;
    const obl = 23.4393 * RAD;
    for (let lon = 0; lon < 360; lon += 6) {
      const l = lon * RAD;
      const raRad = Math.atan2(Math.sin(l) * Math.cos(obl), Math.cos(l));
      const decRad = Math.asin(Math.sin(obl) * Math.sin(l));
      let raDeg = raRad * DEG;
      if (raDeg < 0) raDeg += 360;
      ECLIPTIC_NODES.push({ ra: raDeg / 15, dec: decRad * DEG });
    }
  })();

  const AfterglowSkyCatalog = {
    stars: STARS,
    starMap: STAR_MAP,
    constellations: CONSTELLATIONS,
    nebulae: NEBULAE,
    milkyWayNodes: MILKY_WAY_NODES,
    fieldStars: FIELD_STARS,
    eclipticNodes: ECLIPTIC_NODES,
    galacticToEquatorial,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AfterglowSkyCatalog;
  } else {
    root.AfterglowSkyCatalog = AfterglowSkyCatalog;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
