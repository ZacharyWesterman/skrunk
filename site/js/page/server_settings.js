let ServerModules = []

export async function init() {
	_('group', {
		id: 'group',
		options: api('{ getUserGroups }'),
		default: 'EVERY',
	}).then(() => {
		$.bind('group', update_module_checkboxes)
	})

	_('server_info', api('{ getSystemInfo { storage { name total free used } } }'))
	_('server_apikeys', api('{ getAPIKeys { key description created perms } }'))

	let cfg = api.get_json('/config/configs.json')
	let s_cfg = api(`{getConfigs {
			__typename
			...on ConfigList { configs { name value } }
			...on InsufficientPerms { message }
		}}`)

	let modl = api.get_json('/config/modules.json')
	let promise = _('server_modules', modl)
	const modules = await api('{getServerEnabledModules(group: null)}')
	ServerModules = modules

	await promise

	//Lock modules if they have a required module which is not enabled.
	for (const m of await modl) {
		if (m.requires?.length) {
			for (const i of m.requires) {
				const parent_field = $(`module-${i}`)
				const prev_onclick = parent_field.onclick || (() => { })
				parent_field.onclick = () => {
					prev_onclick()

					let disabled = false
					for (const x of m.requires) {
						if (!$(`module-${x}`).checked) {
							disabled = true
							break
						}
					}

					const this_field = $(`module-${m.id}`)
					if (disabled && this_field.checked) {
						set_module_enabled(m.id, !disabled, m.config)
					}
					this_field.disabled = disabled
				}

				//Disable any modules that are missing required parent modules.
				if (!modules.includes(i)) {
					$(`module-${m.id}`).disabled = true
				}
			}
		}
	}

	for (const m of modules) {
		const modl = $(`module-${m}`)
		if (modl)
			modl.checked = true
		else
			console.warn('Module not found:', m)
	}

	//Build configs list
	const set_configs = await s_cfg
	let configs = (await cfg).map(c => {
		c.enabled = c.module ? $(`module-${c.module}`).checked : true
		c.value = set_configs.configs.find(x => x.name === c.id)?.value || ''
		return c
	})

	await _('server_configs', configs)
}

export async function set_module_enabled(module_id, enabled, requires_config) {
	const group = $.val('group')

	await api(`
		mutation ($module_id: String!, $enabled: Boolean!, $group: String) {
			setModuleEnabled(module_id: $module_id, enabled: $enabled, group: $group)
		}`, {
		module_id: module_id,
		enabled: enabled,
		group: group || null,
	})

	const id = `icon-module-${module_id}`
	$.blink(id)

	$(`module-${module_id}`).checked = enabled

	if (!group) {
		const exists = ServerModules.indexOf(module_id) > -1
		if (enabled && !exists) {
			ServerModules.push(module_id)
		}
		else if (!enabled && exists) {
			ServerModules.splice(ServerModules.indexOf(module_id), 1)
		}
	}

	//Build configs list
	let cfg = api.get_json('/config/configs.json')
	const set_configs = await api(`{getConfigs {
			__typename
			...on ConfigList { configs { name value } }
			...on InsufficientPerms { message }
		}}`)
	let configs = (await cfg).map(c => {
		c.enabled = c.module ? $(`module-${c.module}`).checked : true
		c.value = set_configs.configs.find(x => x.name === c.id)?.value || ''
		return c
	})
	await _('server_configs', configs)

	reset_modules(await api('{getEnabledModules}'))

	if (requires_config && enabled) {
		$.toggle_expand('server-configs', true)
	}
}

export async function set_config(config_id) {
	const value = $.val(`config-${config_id}`) || null
	const res = api(`mutation ($name: String!, $value: String) {
			setConfig (name: $name, value: $value)
		}`, {
		name: config_id,
		value: value,
	})

	if (res) {
		$.blink(`icon-config-${config_id}`)
	}
	else {
		_.modal({
			type: 'error',
			title: 'ERROR',
			text: 'Failed to set config value for "' + config_id + '".',
			buttons: ['OK'],
		}).catch(() => { })
	}
}

export async function create_api_key() {
	if ($.val('server-new-apikey') === '') {
		$.flash('server-new-apikey')
		return
	}

	const perms = $.val('server-new-permission')

	await api(`mutation ($description: String!, $permissions: [String!]!) {
			createAPIKey (description: $description, permissions: $permissions)
		}`, {
		description: $.val('server-new-apikey'),
		permissions: perms ? perms.split(' ') : [],
	})

	$('server-new-apikey').value = ''
	$('server-new-permission').value = ''

	_('server_apikeys', api('{ getAPIKeys { key description created perms } }'))
}

export async function delete_api_key(key) {
	const res = await _.modal({
		type: 'question',
		title: 'Delete API Key?',
		text: 'Are you sure you want to permanently revoke this API key? Any services that use this key will no longer have access, and a new API key will need to be generated for them.',
		buttons: ['Yes', 'No'],
	}).catch(() => 'no')

	if (res !== 'yes') return

	await api(`mutation ($key: String!) {
			deleteAPIKey (key: $key)
		}`, {
		key: key,
	})

	_('server_apikeys', api('{ getAPIKeys { key description created perms } }'))
}

export async function clip(text) {
	await navigator.clipboard.writeText(text)
	_.modal({
		text: 'Copied API key to clipboard!',
		no_cancel: true,
	}).catch(() => { })
	setTimeout(_.modal.cancel, 800)
}

export async function update_module_checkboxes() {
	const is_a_group = !!$.val('group')

	const modules = await api(`
		query ($group: String) {
			getServerEnabledModules (group: $group)
		}`, {
		group: $.val('group') || null,
	})
	const all_modules = (await api.get_json('/config/modules.json'))

	if (!is_a_group) ServerModules = modules

	all_modules.forEach(i => {
		const field = $(`module-${i.id}`)
		$.toggle(`module-row-${i.id}`, !is_a_group || !i.global_only)
		field.checked = modules.includes(i.id)
		field.disabled = is_a_group && !ServerModules.includes(i.id)
	})

	$.blink('group-checkmark')
}
