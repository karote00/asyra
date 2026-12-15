import { english } from '../i18n/text'

export const say = (en: string, tw: string) => (english ? en : tw)

export function today() {
  const d = new Date()

  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')
  ].join('-')
}

export const official = {
  family: 'https://www.nfa.gov.tw/cht/index.php?code=list&ids=1520',
  rooms: 'https://fsm.119.gov.taipei/w/fsm119/Earthquake_21103015463628538',
  visit: 'https://fsm.119.gov.taipei/w/fsm119/Earthquake_21103015501912963',
  list: 'https://www.doe.gov.taipei/News_Content.aspx?n=BA819C04388F2B6E&s=929AD2A327986813&sms=69B4E6B26379EE4E',
  class: 'https://fsm.119.gov.taipei/w/fsm119/visit',
  records: 'https://cmo.gov.taipei/cp.aspx?n=023341AF71C3812D',
  status: 'https://data.gov.tw/dataset/12849'
}
