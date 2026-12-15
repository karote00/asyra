import { say as s } from './language'

export const sites = [
  {
    label: s('Meeting park', '集合公園'),
    sample: s('River Park', '晴川公園'),
    hint: s(
      'Use the park from your drill, or give it a practice name.',
      '沿用集合演練的公園，或先取一個練習用的地名。'
    ),
    entry: s('Clock at the north gate', '北門旁的時鐘'),
    question: s('Is this gate open at night?', '晚上這個門會關嗎？')
  },
  {
    label: s('Backup', '備用地點'),
    sample: s('River Library', '晴川圖書館'),
    hint: s(
      'Choose a different place from the first one.',
      '想想第一個地方去不了時，另一個約定地點在哪裡。'
    ),
    entry: s('Main door facing the square', '面對廣場的正門'),
    question: s('Can we reach this gate on days off?', '休館日能走到門口嗎？')
  },
  {
    label: s('Shelter', '收容處所'),
    sample: s('River School', '晴川國小'),
    hint: s(
      'Find a place in the local directory. Use a nickname here.',
      '先查所在地的收容處所名冊，練習時用化名。'
    ),
    entry: s('Gate beside the playground', '操場旁的側門'),
    question: s('Which gate would be used?', '開設時從哪個門進去？')
  },
  {
    label: 'AED',
    sample: s('Sports center lobby, 1F', '運動中心一樓大廳'),
    hint: s(
      'Include the building, floor and a nearby sign.',
      '寫建物代稱、樓層和附近標誌。'
    ),
    entry: s('By reception', '服務臺旁，入口有階梯'),
    question: s('Is there access outside opening hours?', '閉館後還能進去嗎？')
  },
  {
    label: s('Clinic', '診所'),
    sample: s('River Clinic', '晴川診所'),
    hint: s(
      'Use a name your family can recognize. Skip medical details.',
      '用家人認得的代稱，不需填病歷或看診資料。'
    ),
    entry: s('Ramp at the corner', '轉角有斜坡的入口'),
    question: s('Which days is it closed?', '每週哪天休診？')
  },
  {
    label: s('Water', '供水站'),
    sample: s('Civic hall square', '活動中心前廣場'),
    hint: s(
      'Look for the location in a local notice. Skip if unknown.',
      '先查地方公告的地點，找不到可先跳過。'
    ),
    entry: s('Beside the stop', '公車站牌旁的通道'),
    question: s('Where are hours announced?', '去哪裡查供水時段？')
  }
]
