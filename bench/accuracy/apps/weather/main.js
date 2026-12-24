import axios from 'axios';

const $ = (s) => document.querySelector(s);
const settings = JSON.parse($('#settings').textContent);
let report;

async function update() {
  ({ data: report } = await axios.get('/api/bench/weather'));
  const { now, station } = report;
  $('#board').innerHTML = `
    <h2 id="place">${station.name}</h2>
    <p id="height">${station.elevation.toLocaleString('en-US')} m above the sea</p>
    <img id="icon" src="${now.icon}" alt="${now.sky}" width="20">
    <p id="temp">${now.temp.toFixed(1)}°C</p>
    <p id="feels">Feels like ${Math.round(now.feels)}°</p>
    <p id="fahrenheit">${Math.round(now.temp * 1.8 + 32)}°F</p>
    <p id="humidity">${Math.round(now.humidity * 100)}%</p>
    <p id="wind">${now.wind} km/h</p>
    <p id="rain">${now.rain} mm</p>
    <p id="sky">${now.sky}</p>
    <p id="advice">${now.rain ? 'Take an umbrella' : 'No umbrella needed'}</p>`;
  $('#foot').textContent = `Observed at ${new Date(report.observed).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} in ${settings.region}`;
}

function drawDays() {
  $('#days').textContent = '';
  for (const { day, high, low } of report.days) {
    const li = $('#days').appendChild(document.createElement('li'));
    li.appendChild(document.createElement('b')).textContent = day;
    li.appendChild(document.createElement('i')).textContent = `${high}°`;
    li.appendChild(document.createElement('u')).textContent = `${low}°`;
  }
}

$('#more').addEventListener('click', drawDays);
$('#airbtn').addEventListener('click', async () => {
  $('#air').textContent = 'Checking';
  const { data } = await axios.get('/api/bench/air');
  $('#air').innerHTML = `Index <b id="index">${data.index}</b>, <span id="level">${data.level}</span>`;
  $('#air').append(Object.assign(document.createElement('small'), { id: 'main', textContent: `mostly ${data.pollutant}` }));
});
update();
setInterval(update, 150);
