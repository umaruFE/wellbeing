import api from '../../services/api';

export const packEndpoint = '/api/activity-packs';
export const savePack = body => api.request(packEndpoint, {method:'POST', body:JSON.stringify(body)});
export const packModules = {
  song:'song-writing', music:'music-star-quest', yoga:'interactive-yoga',
  speak:'spin-speak', doodle:'doodle', 'move-match':'move-match',
};
