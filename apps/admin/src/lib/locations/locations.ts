export interface CountryLocationData {
  name: string;
  states: Record<string, string[]>;
}

/**
 * Curated Country -> State -> City dataset for cascading location dropdowns.
 * Includes all Indian states & union territories with major cities plus key international hubs.
 */
export const WORLD_LOCATIONS: CountryLocationData[] = [
  {
    name: 'India',
    states: {
      'Andhra Pradesh': ['Visakhapatnam', 'Vijayawada', 'Guntur', 'Nellore', 'Tirupati', 'Kurnool', 'Rajahmundry', 'Kakinada'],
      'Arunachal Pradesh': ['Itanagar', 'Naharlagun', 'Pasighat', 'Tawang'],
      'Assam': ['Guwahati', 'Silchar', 'Dibrugarh', 'Jorhat', 'Nagaon', 'Tinsukia'],
      'Bihar': ['Patna', 'Gaya', 'Bhagalpur', 'Muzaffarpur', 'Darbhanga', 'Purnia'],
      'Chhattisgarh': ['Raipur', 'Bhilai', 'Bilaspur', 'Korba', 'Durg'],
      'Delhi': ['New Delhi', 'Delhi', 'Dwarka', 'Rohini', 'Saket'],
      'Goa': ['Panaji', 'Margao', 'Vasco da Gama', 'Mapusa', 'Ponda'],
      'Gujarat': ['Ahmedabad', 'Surat', 'Vadodara', 'Rajkot', 'Gandhinagar', 'Bhavnagar', 'Jamnagar', 'Junagadh', 'Anand', 'Navsari', 'Vapi', 'Mehsana', 'Bharuch', 'Morbi'],
      'Haryana': ['Gurugram', 'Faridabad', 'Panipat', 'Ambala', 'Karnal', 'Hisar', 'Rohtak', 'Sonipat'],
      'Himachal Pradesh': ['Shimla', 'Dharamshala', 'Solan', 'Mandi', 'Kullu', 'Baddi'],
      'Jammu and Kashmir': ['Srinagar', 'Jammu', 'Anantnag', 'Baramulla', 'Udhampur'],
      'Jharkhand': ['Ranchi', 'Jamshedpur', 'Dhanbad', 'Bokaro', 'Hazaribagh'],
      'Karnataka': ['Bengaluru', 'Mysuru', 'Mangaluru', 'Hubballi-Dharwad', 'Belagavi', 'Kalaburagi', 'Udupi', 'Tumakuru'],
      'Kerala': ['Kochi', 'Thiruvananthapuram', 'Kozhikode', 'Thrissur', 'Kollam', 'Kannur', 'Kottayam'],
      'Ladakh': ['Leh', 'Kargil'],
      'Madhya Pradesh': ['Indore', 'Bhopal', 'Jabalpur', 'Gwalior', 'Ujjain', 'Sagar', 'Satna'],
      'Maharashtra': ['Mumbai', 'Pune', 'Nagpur', 'Thane', 'Nashik', 'Navi Mumbai', 'Aurangabad', 'Solapur', 'Kolhapur', 'Amravati'],
      'Manipur': ['Imphal', 'Thoubal', 'Bishnupur'],
      'Meghalaya': ['Shillong', 'Tura', 'Jowai'],
      'Mizoram': ['Aizawl', 'Lunglei', 'Champhai'],
      'Nagaland': ['Kohima', 'Dimapur', 'Mokokchung'],
      'Odisha': ['Bhubaneswar', 'Cuttack', 'Rourkela', 'Berhampur', 'Sambalpur', 'Puri'],
      'Puducherry': ['Puducherry', 'Karaikal', 'Mahe', 'Yanam'],
      'Punjab': ['Ludhiana', 'Amritsar', 'Jalandhar', 'Patiala', 'Bathinda', 'Mohali'],
      'Rajasthan': ['Jaipur', 'Jodhpur', 'Udaipur', 'Kota', 'Ajmer', 'Bikaner', 'Alwar', 'Bhilwara'],
      'Sikkim': ['Gangtok', 'Namchi', 'Gyalshing'],
      'Tamil Nadu': ['Chennai', 'Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem', 'Tiruppur', 'Erode', 'Vellore', 'Hosur'],
      'Telangana': ['Hyderabad', 'Warangal', 'Nizamabad', 'Karimnagar', 'Khammam'],
      'Tripura': ['Agartala', 'Udaipur', 'Dharmanagar'],
      'Uttar Pradesh': ['Lucknow', 'Noida', 'Ghaziabad', 'Kanpur', 'Agra', 'Varanasi', 'Prayagraj', 'Meerut', 'Bareilly', 'Gorakhpur'],
      'Uttarakhand': ['Dehradun', 'Haridwar', 'Haldwani', 'Roorkee', 'Rishikesh', 'Nainital'],
      'West Bengal': ['Kolkata', 'Howrah', 'Siliguri', 'Durgapur', 'Asansol', 'Kharagpur'],
      'Chandigarh': ['Chandigarh'],
      'Andaman and Nicobar Islands': ['Port Blair'],
      'Dadra and Nagar Haveli and Daman and Diu': ['Daman', 'Diu', 'Silvassa'],
      'Lakshadweep': ['Kavaratti'],
    },
  },
  {
    name: 'United Arab Emirates',
    states: {
      'Dubai': ['Dubai', 'Jebel Ali', 'Deira'],
      'Abu Dhabi': ['Abu Dhabi', 'Al Ain', 'Mussafah'],
      'Sharjah': ['Sharjah', 'Khor Fakkan'],
      'Ajman': ['Ajman'],
      'Ras Al Khaimah': ['Ras Al Khaimah'],
      'Fujairah': ['Fujairah'],
      'Umm Al Quwain': ['Umm Al Quwain'],
    },
  },
  {
    name: 'Saudi Arabia',
    states: {
      'Riyadh': ['Riyadh', 'Al Kharj'],
      'Makkah': ['Jeddah', 'Makkah', 'Taif'],
      'Eastern Province': ['Dammam', 'Khobar', 'Dhahran', 'Jubail'],
      'Madinah': ['Madinah', 'Yanbu'],
    },
  },
  {
    name: 'Qatar',
    states: {
      'Doha': ['Doha', 'West Bay'],
      'Al Rayyan': ['Al Rayyan'],
      'Al Wakrah': ['Al Wakrah'],
    },
  },
  {
    name: 'Oman',
    states: {
      'Muscat': ['Muscat', 'Seeb', 'Bawshar'],
      'Dhofar': ['Salalah'],
      'Al Batinah North': ['Sohar'],
    },
  },
  {
    name: 'Singapore',
    states: {
      'Central Region': ['Singapore', 'Marina Bay', 'Orchard'],
      'East Region': ['Tampines', 'Bedok', 'Changi'],
      'West Region': ['Jurong East', 'Jurong West', 'Clementi'],
    },
  },
  {
    name: 'United Kingdom',
    states: {
      'England': ['London', 'Manchester', 'Birmingham', 'Leeds', 'Bristol', 'Liverpool'],
      'Scotland': ['Edinburgh', 'Glasgow', 'Aberdeen'],
      'Wales': ['Cardiff', 'Swansea'],
      'Northern Ireland': ['Belfast'],
    },
  },
  {
    name: 'United States',
    states: {
      'California': ['Los Angeles', 'San Francisco', 'San Diego', 'San Jose'],
      'New York': ['New York City', 'Buffalo', 'Rochester', 'Albany'],
      'Texas': ['Houston', 'Dallas', 'Austin', 'San Antonio'],
      'Florida': ['Miami', 'Orlando', 'Tampa', 'Jacksonville'],
      'Illinois': ['Chicago', 'Aurora', 'Naperville'],
      'Washington': ['Seattle', 'Bellevue', 'Tacoma'],
    },
  },
  {
    name: 'Canada',
    states: {
      'Ontario': ['Toronto', 'Ottawa', 'Mississauga', 'Brampton'],
      'British Columbia': ['Vancouver', 'Victoria', 'Surrey'],
      'Alberta': ['Calgary', 'Edmonton'],
      'Quebec': ['Montreal', 'Quebec City'],
    },
  },
  {
    name: 'Australia',
    states: {
      'New South Wales': ['Sydney', 'Newcastle', 'Wollongong'],
      'Victoria': ['Melbourne', 'Geelong'],
      'Queensland': ['Brisbane', 'Gold Coast'],
      'Western Australia': ['Perth'],
    },
  },
  {
    name: 'Germany',
    states: {
      'Bavaria': ['Munich', 'Nuremberg', 'Augsburg'],
      'Berlin': ['Berlin'],
      'North Rhine-Westphalia': ['Cologne', 'Düsseldorf', 'Dortmund'],
      'Hesse': ['Frankfurt', 'Wiesbaden'],
    },
  },
  {
    name: 'Nepal',
    states: {
      'Bagmati': ['Kathmandu', 'Lalitpur', 'Bhaktapur'],
      'Gandaki': ['Pokhara'],
      'Koshi': ['Biratnagar', 'Dharan'],
    },
  },
  {
    name: 'Sri Lanka',
    states: {
      'Western Province': ['Colombo', 'Negombo', 'Dehiwala'],
      'Central Province': ['Kandy'],
      'Southern Province': ['Galle'],
    },
  },
];

export function getCountryOptions(currentValue?: string | null): Array<{ label: string; value: string }> {
  const names = WORLD_LOCATIONS.map((c) => c.name);
  if (currentValue && !names.includes(currentValue)) {
    names.unshift(currentValue);
  }
  return [
    { value: '', label: 'Select Country' },
    ...names.map((name) => ({ value: name, label: name })),
  ];
}

export function getStateOptions(
  countryName?: string | null,
  currentValue?: string | null,
): Array<{ label: string; value: string }> {
  const country = WORLD_LOCATIONS.find((c) => c.name === countryName);
  const states = country ? Object.keys(country.states) : [];
  if (currentValue && !states.includes(currentValue)) {
    states.unshift(currentValue);
  }
  return [
    { value: '', label: countryName ? 'Select State' : 'Select Country first' },
    ...states.map((state) => ({ value: state, label: state })),
  ];
}

export function getCityOptions(
  countryName?: string | null,
  stateName?: string | null,
  currentValue?: string | null,
): Array<{ label: string; value: string }> {
  const country = WORLD_LOCATIONS.find((c) => c.name === countryName);
  const cities = country && stateName ? [...(country.states[stateName] ?? [])] : [];
  if (currentValue && !cities.includes(currentValue)) {
    cities.unshift(currentValue);
  }
  return [
    { value: '', label: stateName ? 'Select City' : 'Select State first' },
    ...cities.map((city) => ({ value: city, label: city })),
  ];
}
