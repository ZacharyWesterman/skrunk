window.EnabledModules = [] //These are loaded on page load
let ModuleConfig = {}
let HaveModelViewer = false

window.fullscreen = function () {
	if (!document.fullscreenElement) {
		const elem = document.documentElement
		if (elem.requestFullscreen) elem.requestFullscreen()
		else if (elem.webkitRequestFullscreen) elem.webkitRequestFullscreen()
	}
	else {
		document.exitFullscreen()
	}
}

window.load_model_viewer = () => {
	if (!HaveModelViewer) {
		HaveModelViewer = true
		let abort = new AbortController()
		let im = import('/js/libs/model-viewer.min.js') //Only import this when it's needed
		let slow_connection = false
		const fn = () => {
			slow_connection = true
			show_raw_error_message('Loading model viewer. This will only happen once...')
			slow_load = setTimeout(fn, 6000)
		}

		let slow_load = setTimeout(fn, 1000)

		im.then(() => {
			if (slow_connection) {
				clear_error_message()
				show_raw_error_message('Model viewer loaded!')
			}
			clearTimeout(slow_load)
		})
	}

	return ''
}

window.load_dashboard = async () => {
	environment.set_param('page') //wipe page param

	$.hide('content')
	await inject('content', await api.snippit('dashboard_header', true))

	set_title()
	load_widgets()

	setTimeout(() => $.show('content'), 200)
}

window.new_xkcd = async () => {
	const res = await api.get_json('xkcd')
	$('xkcd').innerHTML = `
	<h3 style="text-align:center;">${res.title}</h3>
	<div title="${res.alt}" style="text-align: center;">
		<img style="max-width: 100%;" src="${res.img}" alt="${safe_html(res.alt)}"/>
	</div>
	`
}

window.set_navbar = function (name) {
	let result = []
	for (let config of ModuleConfig[name]) {
		if (config.module && !EnabledModules.includes(config.module)) continue
		if (config.perms && SelfUserData.perms.filter(x => config.perms.includes(x)).length !== config.perms.length) continue

		if (config.goto) config.action = `set_navbar('${config.goto}'); ${config.action}`

		result.push(config)
	}

	_('navbar', result)
}

window.reset_modules = modules => {
	EnabledModules = modules
	set_navbar('default')
}

async function load_widgets() {
	const field = $('widget-container')

	const widget_config = await api.get_json('config/widgets.json')

	field.innerHTML = ''

	const column_ct = environment.mobile ? 1 : 2
	for (let i = 0; i < column_ct; ++i) field.innerHTML += `<span id="widget-column-${i}"></span>`

	let i = -1
	for (const config of widget_config) {
		i = (i + 1) % column_ct

		//Only show widgets if their respective module is enabled.
		if (config.module && !EnabledModules.includes(config.module)) continue

		//Only show widgets if user has the respective permissions.
		if (config.perms && config.perms.filter(i => has_perm(i)).length === 0) continue

		//Build prelim widget
		const widget = document.createElement('div')
		const title = document.createElement('h3')
		const w_inner = document.createElement('div')
		const w_body = document.createElement('div')

		if (config.title) {
			if (config.icon) {
				const icon = document.createElement('i')
				icon.classList.add('fa-solid', `fa-${config.icon}`, 'fa-lg')
				title.appendChild(icon)
				title.appendChild(document.createTextNode(' ' + config.title))
			} else {
				title.innerText = config.title
			}
		} else {
			title.innerHTML = `<span class="emphasis">NO TITLE : ${config.id}</span>`
		}

		w_body.innerHTML = '<i class="gg-spinner"></i>'
		widget.classList.add('widget', 'hidden')
		widget.id = `widget-${config.id}`

		w_inner.append(title, w_body)
		widget.append(w_inner)
		const parent = $(`widget-column-${i}`)
		parent.append(widget)
		$.show(widget)

		// Minimize icon
		const minimize = document.createElement('i')
		minimize.id = `widget-close-${config.id}`
		minimize.classList.add('fa-solid', 'fa-square-xmark', 'clickable', 'right')
		minimize.onclick = async () => {
			await $.hide(widget, true)
			parent.removeChild(widget)
		}
		title.appendChild(minimize)

		//Load the widget data (don't block)
		import(`/js/widgets/${config.id}.js`).then(async module => {
			// If widget failed or is disabled, just delete it.
			if (await module.default(config, w_body) === false) {
				widget.parentElement.removeChild(widget)
			}
		}).catch(e => {
			w_body.innerHTML = `<div class="emphasis">ERROR (${config.id}):<br>${e}</div>`
		})
	}
}

async function init() {
	//Periodically check for any unread notifications
	async function check_notifs() {
		push.show_notifs()
		setTimeout(check_notifs, 30000) //Check once every 30 seconds
	}
	check_notifs()

	const promise = api('{getEnabledModules}')
	const promise2 = api.get_json('config/navbar.json')

	await query.require('users')

	//Load user theme (regardless of cookies)
	await query.users.get(api.username).then(async data => {
		if (data.__typename !== 'UserData') {
			//If user data does not exist, we don't want them to have access. Kick them out.
			_.modal({
				type: 'error',
				title: 'ERROR',
				text: data.message,
				buttons: ['OK']
			}).then(() => api.logout()).catch(() => { })
			return
		}

		window.SelfUserData = data

		//Wipe theme data
		_.css.wipe()

		//Load user colors
		for (const i of data.theme.colors || []) {
			_.css.set_var(i.name, i.value)
		}

		//Load user sizes
		for (const i of data.theme.sizes || []) {
			_.css.set_var(i.name, i.value)
		}

		//Save theme to local storage
		api.write_cookies()

		ModuleConfig = await promise2
		promise.then(reset_modules)
	})

	const page = environment.get_param('page')
	await (page ? dashnav(page) : load_dashboard())

	await promise
	await promise2

	//After user has been on the site for a little while, pre-fetch all the site content.
	//This will give the appearance of instantly loading different screens,
	//even on slow connections.
	setTimeout(async () => {
		console.log('Loading site content in the background...')
		await api.preload()
		console.log('Finished loading site content.')
	}, 10_000)
}

init()

window.start_tutorial = async field_name => {
	const choice = await _.modal({
		type: 'question',
		title: 'Start Tutorial?',
		text: 'The tutorial will guide you through the usage of various features on this page.',
		buttons: ['Yes', 'No'],
	})

	if (choice !== 'yes') {
		return
	}

	import("/js/tutorials.js").then(i => i.default(field_name))
}
